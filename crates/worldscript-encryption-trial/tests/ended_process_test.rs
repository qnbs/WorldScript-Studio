//! The process ends at every step of a conversion: killed from outside, without any chance to tidy
//! up. The next start must find the whole project, readable before the switch and encrypted after it.

mod common;

use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Command, Stdio};

use common::{decrypted_files, enough_space, names, readable_files, TempDir};
use worldscript_encryption_trial::{
    Conversion, EncryptedFolder, Form, Prepared, Step, TrialRoot, WRITERS_LOCK_FILE,
};
use worldscript_secure_storage::secure_store::MemorySecretStore;

const CHILD_DIR: &str = "WS_ENCRYPTION_TRIAL_CHILD_DIR";
const CHILD_STEP: &str = "WS_ENCRYPTION_TRIAL_CHILD_STEP";
const REACHED: &str = "reached";

/// Not a test of its own: the process that is killed. It stops at the wanted step and waits.
#[test]
fn child_converts_until_it_is_killed() {
    let (Ok(dir), Ok(wanted)) = (std::env::var(CHILD_DIR), std::env::var(CHILD_STEP)) else {
        return;
    };
    let store = MemorySecretStore::new();
    let root = TrialRoot::open(Path::new(&dir), &store).expect("open");
    let prepared = Prepared::new().expect("keys");
    let shown = prepared.recovery_key().in_groups();
    fs::write(Path::new(&dir).with_extension("paper"), shown.as_bytes()).expect("on paper");
    let conversion = Conversion {
        root: &root,
        store: &store,
        keys: &prepared.confirm(&shown).expect("the right key"),
        free_space: enough_space,
    };
    let stop = |step: Step| {
        if format!("{step:?}") == wanted {
            println!("\n{REACHED}");
            std::io::stdout().flush().expect("told");
            loop {
                std::thread::park();
            }
        }
    };
    conversion.run(stop).expect("encrypted");
    panic!("{wanted} was never reached");
}

fn convert_and_kill_after(dir: &Path, step: Step) {
    let mut child = Command::new(std::env::current_exe().expect("this test"))
        .args([
            "--exact",
            "child_converts_until_it_is_killed",
            "--nocapture",
        ])
        .env(CHILD_DIR, dir)
        .env(CHILD_STEP, format!("{step:?}"))
        .stdout(Stdio::piped())
        .spawn()
        .expect("the second process");
    let output = BufReader::new(child.stdout.take().expect("its output"));
    let reached = output
        .lines()
        .any(|line| line.is_ok_and(|line| line == REACHED));
    child.kill().expect("killed");
    child.wait().expect("gone");
    assert!(reached, "{step:?}");
}

#[test]
fn the_whole_project_is_there_after_the_process_ended_at_any_step() {
    for step in Step::ALL {
        let dir = TempDir::with_test_data("ended");
        let before = readable_files(&dir.0);
        convert_and_kill_after(&dir.0, step);
        let paper = dir.0.with_extension("paper");
        let recovery_key = fs::read_to_string(&paper).expect("the paper");
        fs::remove_file(paper).expect("the paper goes");

        // Twice: tidying up once must not leave work or damage for the next start.
        for _ in 0..2 {
            let store = MemorySecretStore::new();
            let root = TrialRoot::open(&dir.0, &store).expect("the next start");
            let form = root.form().expect("form");
            assert_eq!(form != Form::Readable, step.is_after_switch(), "{step:?}");
            if step.is_after_switch() {
                let folder = EncryptedFolder::restore(&root, &store, &recovery_key);
                assert_eq!(
                    decrypted_files(&folder.expect("restored")),
                    before,
                    "{step:?}"
                );
                let (aside, _) = root.readable_copy().expect("read").expect("still there");
                assert_eq!(readable_files(&aside), before, "{step:?}");
                assert!(dir.0.join(WRITERS_LOCK_FILE).is_dir(), "{step:?}");
            } else {
                assert_eq!(readable_files(&dir.0), before, "{step:?}");
                assert!(!dir.0.join(WRITERS_LOCK_FILE).is_dir(), "{step:?}");
            }
            let left_over = |name: &String| name.ends_with(".part") || name.ends_with("-before");
            assert!(!names(&dir.0).iter().any(left_over), "{step:?}");
        }
    }
}

#[test]
fn regression_state_loss_immediately_after_switch_preserves_recovery() {
    let dir = TempDir::with_test_data("lost-state");
    convert_and_kill_after(&dir.0, Step::Switched);
    let paper = dir.0.with_extension("paper");
    let shown = fs::read_to_string(&paper).expect("recovery");
    fs::remove_file(paper).expect("collected");
    let state = dir.0.join("encryption-state.json");
    let saved = fs::read(&state).expect("state");
    fs::remove_file(&state).expect("state lost");
    let copy = names(&dir.0)
        .into_iter()
        .find(|n| n.starts_with("encrypted-"))
        .expect("copy");
    let package = dir.0.join(copy).join("recovery.wsrp");
    let bytes = fs::read(&package).expect("package");
    let store = MemorySecretStore::new();
    for _ in 0..2 {
        let result = TrialRoot::open(&dir.0, &store);
        assert!(
            fs::read(&package).is_ok_and(|current| current == bytes),
            "lost package"
        );
        assert!(result.is_err());
    }
    fs::write(state, saved).expect("restore original state");
    let root = TrialRoot::open(&dir.0, &store).expect("reopen");
    assert!(EncryptedFolder::restore(&root, &store, &shown).is_ok());
}

/// The process can also end in the middle of a file. Every file of the unfinished copy is cut at the
/// start, inside its first bytes and in the middle; the readable project opens all the same.
#[test]
fn a_file_cut_off_while_it_was_written_never_blocks_the_next_start() {
    let dir = TempDir::with_test_data("cut-off");
    let before = readable_files(&dir.0);
    for part in 0..4 {
        convert_and_kill_after(&dir.0, Step::Copied);
        fs::remove_file(dir.0.with_extension("paper")).expect("collected");
        let copy = names(&dir.0)
            .into_iter()
            .find(|name| name.starts_with("encrypted-"))
            .expect("the unfinished copy");
        for name in names(&dir.0.join(&copy)) {
            let path = dir.0.join(&copy).join(name);
            let bytes = fs::read(&path).expect("read");
            let end = [0, 2, 9, bytes.len() / 2][part];
            fs::write(&path, &bytes[..end]).expect("cut off");
        }
        let root = TrialRoot::open(&dir.0, &MemorySecretStore::new()).expect("opens");
        assert_eq!(root.form().expect("form"), Form::Readable);
        assert_eq!(readable_files(&dir.0), before);
        assert!(!names(&dir.0).contains(&copy), "tidied up");
    }
}

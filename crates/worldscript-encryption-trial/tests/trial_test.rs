//! Store, close, open and restore one encrypted test project.

mod common;

use std::fs::{self, File};
use std::path::Path;

use common::{
    copy_dir, decrypted_files, enough_space, names, readable_files, TempDir, PROJECT, TEXT,
};
use worldscript_encryption_trial::{
    free_space, Conversion, EncryptedFolder, Form, Prepared, RecoveryKey, Step, TrialError,
    TrialRoot, FOLDERS, WRITERS_LOCK_FILE,
};
use worldscript_secure_storage::secure_store::MemorySecretStore;
#[cfg(unix)]
use worldscript_secure_storage::secure_store::SecretStore;

const PROJECT_FILE: &str = "projects/encryption-trial-1/project.json";

/// Encrypts `dir` and returns the recovery key as shown.
fn encrypt(dir: &Path, store: &MemorySecretStore) -> String {
    let root = TrialRoot::open(dir, store).expect("the trial folder");
    let prepared = Prepared::new().expect("keys");
    let shown = prepared.recovery_key().in_groups().to_string();
    let keys = prepared.confirm(&shown).expect("the right key");
    let mut steps = Vec::new();
    convert(&root, store, &keys, |step| steps.push(step)).expect("encrypted");
    assert_eq!(steps, Step::ALL);
    shown
}

/// Test data that is encrypted already, and opened again.
fn encrypted(name: &str) -> (TempDir, MemorySecretStore, TrialRoot) {
    let dir = TempDir::with_test_data(name);
    let store = MemorySecretStore::new();
    encrypt(&dir.0, &store);
    let root = TrialRoot::open(&dir.0, &store).expect("open");
    (dir, store, root)
}

fn convert(
    root: &TrialRoot,
    store: &MemorySecretStore,
    keys: &worldscript_encryption_trial::Confirmed,
    after: impl FnMut(Step),
) -> Result<(), TrialError> {
    let conversion = Conversion {
        root,
        store,
        keys,
        free_space: enough_space,
    };
    conversion.run(after)
}

fn code<T>(result: Result<T, TrialError>) -> &'static str {
    result.err().map_or("ok", |error| error.code())
}

fn confirmed() -> worldscript_encryption_trial::Confirmed {
    let prepared = Prepared::new().expect("keys");
    let shown = prepared.recovery_key().in_groups();
    prepared.confirm(&shown).expect("the right key")
}

#[test]
fn a_project_is_stored_closed_and_opened_again() {
    let dir = TempDir::with_test_data("open");
    let before = readable_files(&dir.0);
    let store = MemorySecretStore::new();
    encrypt(&dir.0, &store);

    let root = TrialRoot::open(&dir.0, &store).expect("open again");
    let mut folder = EncryptedFolder::open(&root, &store).expect("the key is in the store");
    assert_eq!(decrypted_files(&folder), before);

    folder.write(PROJECT_FILE, b"geschrieben").expect("saved");
    folder.write("images/new.bin", b"neu").expect("saved");
    drop(folder);
    drop(root);

    let root = TrialRoot::open(&dir.0, &store).expect("open again");
    let folder = EncryptedFolder::open(&root, &store).expect("open again");
    let mut expected = before;
    expected.insert(PROJECT_FILE.to_owned(), b"geschrieben".to_vec());
    expected.insert("images/new.bin".to_owned(), b"neu".to_vec());
    assert_eq!(decrypted_files(&folder), expected);
}

#[test]
fn neither_text_nor_names_can_be_read_without_the_key() {
    let dir = TempDir::with_test_data("unreadable");
    let store = MemorySecretStore::new();
    let shown = encrypt(&dir.0, &store);
    TrialRoot::open(&dir.0, &store)
        .and_then(|root| root.delete_readable_copy(&store))
        .expect("the readable copy goes when asked");

    let mut everything = Vec::new();
    let mut open = vec![dir.0.clone()];
    while let Some(folder) = open.pop() {
        for entry in fs::read_dir(folder).expect("folder") {
            let path = entry.expect("entry").path();
            everything.extend_from_slice(path.to_string_lossy().as_bytes());
            if path.is_dir() {
                open.push(path);
            } else {
                everything.extend(fs::read(path).expect("file"));
            }
        }
    }
    let plain_key = shown.replace('-', "");
    for secret in [
        "niemand",
        "Notizen",
        "cover.bin",
        PROJECT,
        "binder",
        &shown,
        &plain_key,
    ] {
        let found = everything
            .windows(secret.len())
            .any(|window| window == secret.as_bytes());
        assert!(!found, "sensitive data is readable");
    }
}

#[test]
fn the_recovery_key_opens_the_folder_on_a_new_computer() {
    let dir = TempDir::with_test_data("restore");
    let before = readable_files(&dir.0);
    let shown = encrypt(&dir.0, &MemorySecretStore::new());

    let elsewhere = TempDir::new("elsewhere");
    copy_dir(&dir.0, &elsewhere.0);
    let store = MemorySecretStore::new();
    let root = TrialRoot::open(&elsewhere.0, &store).expect("open");
    assert_eq!(code(EncryptedFolder::open(&root, &store)), "key-missing");

    let typed = shown
        .to_lowercase()
        .replace('-', " ")
        .replace('0', "o")
        .replace('1', "l");
    let folder = EncryptedFolder::restore(&root, &store, &typed).expect("restored");
    assert_eq!(decrypted_files(&folder), before);
    drop(folder);
    let folder = EncryptedFolder::open(&root, &store).expect("the key is back in the store");
    assert_eq!(decrypted_files(&folder), before);
}

#[test]
fn a_missing_key_and_a_wrong_one_change_nothing() {
    let dir = TempDir::with_test_data("missing-key");
    encrypt(&dir.0, &MemorySecretStore::new());
    let empty = MemorySecretStore::new();
    let root = TrialRoot::open(&dir.0, &empty).expect("open");
    let before = names(&dir.0);

    let other = Prepared::new().expect("keys").recovery_key().in_groups();
    assert_eq!(code(EncryptedFolder::open(&root, &empty)), "key-missing");
    for (typed, answer) in [
        (other.as_str(), "recovery-failed"),
        ("", "wrong-recovery-key"),
        ("ABCD", "wrong-recovery-key"),
        ("ÄÖÜ!", "wrong-recovery-key"),
    ] {
        assert_eq!(code(EncryptedFolder::restore(&root, &empty, typed)), answer);
    }
    empty.set_unavailable(true);
    assert_eq!(code(EncryptedFolder::open(&root, &empty)), "key-store");
    empty.set_unavailable(false);
    assert!(empty.accounts().is_empty());
    assert_eq!(names(&dir.0), before);
}

#[test]
fn nothing_starts_before_the_recovery_key_was_typed_back() {
    let prepared = Prepared::new().expect("keys");
    let other = Prepared::new().expect("keys");
    let wrong = other.recovery_key().in_groups();
    assert_eq!(code(prepared.confirm(&wrong)), "recovery-failed");
    assert_eq!(code(prepared.confirm("")), "wrong-recovery-key");
    assert!(prepared
        .confirm(&prepared.recovery_key().in_groups())
        .is_ok());
    assert!(!format!("{:?}", prepared.recovery_key()).contains(&*wrong));
}

#[test]
fn the_recovery_key_forgives_what_paper_does_to_it() {
    let shown = "0123-4567-89AB-CDEF-GHJK-MNPQ-RSTV-WXYZ";
    let typed = "o1 23 4567 89ab cdef ghjk mnpq rstv wxyz";
    let read = |text: &str| {
        RecoveryKey::parse(text)
            .expect("a key")
            .in_groups()
            .to_string()
    };
    assert_eq!(read(typed), shown);
    assert_eq!(
        code(RecoveryKey::parse(&format!("{shown}0"))),
        "wrong-recovery-key"
    );
    assert_eq!(
        code(RecoveryKey::parse(&shown.replace('Z', "U"))),
        "wrong-recovery-key"
    );
}

#[test]
fn real_projects_are_refused() {
    let store = MemorySecretStore::new();
    let real = TempDir::new("real");
    fs::create_dir_all(real.0.join("projects/my-novel")).expect("folder");
    assert_eq!(code(TrialRoot::open(&real.0, &store)), "not-test-data");
    assert_eq!(
        code(TrialRoot::create(&real.0, PROJECT, TEXT)),
        "not-test-data"
    );
    assert_eq!(names(&real.0), ["projects"]);

    let new = TempDir::new("real-name");
    assert_eq!(
        code(TrialRoot::create(&new.0, "my-novel", TEXT)),
        "not-test-data"
    );

    let mixed = TempDir::with_test_data("mixed");
    fs::create_dir(mixed.0.join("projects/my-novel")).expect("folder");
    let root = TrialRoot::open(&mixed.0, &store).expect("the marker is there");
    let refused = convert(&root, &store, &confirmed(), |_| panic!("no step may run"));
    assert_eq!(code(refused), "not-test-data");
    assert!(store.accounts().is_empty());
}

#[test]
fn a_running_copy_of_any_version_keeps_the_folder() {
    let dir = TempDir::with_test_data("running");
    let store = MemorySecretStore::new();
    let root = TrialRoot::open(&dir.0, &store).expect("open");
    assert_eq!(code(TrialRoot::open(&dir.0, &store)), "open-elsewhere");

    // What versions since 1.29.7 hold for as long as they run.
    let older = File::create(dir.0.join(WRITERS_LOCK_FILE)).expect("lock file");
    older.lock_shared().expect("shared lock");
    let refused = convert(&root, &store, &confirmed(), |_| panic!("no step may run"));
    assert_eq!(code(refused), "open-elsewhere");
    drop(older);
    convert(&root, &store, &confirmed(), |_| ()).expect("alone now");
    assert_eq!(
        code(convert(&root, &store, &confirmed(), |_| ())),
        "already-encrypted"
    );
}

#[test]
fn older_versions_find_no_lock_file_and_no_folder() {
    let dir = TempDir::with_test_data("older");
    encrypt(&dir.0, &MemorySecretStore::new());
    // `instance_lock.rs` opens it like this, and without it the app refuses to start.
    let mut options = fs::OpenOptions::new();
    options.read(true).write(true).create(true).truncate(false);
    assert!(options.open(dir.0.join(WRITERS_LOCK_FILE)).is_err());
    for folder in FOLDERS {
        assert!(fs::read_dir(dir.0.join(folder)).is_err());
        assert!(fs::create_dir_all(dir.0.join(folder).join("new")).is_err());
    }
}

#[test]
fn a_full_disk_or_a_closed_key_store_leaves_everything_as_it_was() {
    let dir = TempDir::with_test_data("full");
    let before = readable_files(&dir.0);
    let store = MemorySecretStore::new();
    let keys = confirmed();
    let root = TrialRoot::open(&dir.0, &store).expect("open");
    let full = Conversion {
        root: &root,
        store: &store,
        keys: &keys,
        free_space: |_| Ok(1024),
    };
    assert_eq!(
        code(full.run(|_| panic!("no step may run"))),
        "not-enough-space"
    );

    store.set_read_only(true);
    assert_eq!(code(convert(&root, &store, &keys, |_| ())), "key-store");
    store.set_read_only(false);
    drop(root);
    let root = TrialRoot::open(&dir.0, &store).expect("open again");
    assert_eq!(root.form().expect("form"), Form::Readable);
    assert_eq!(readable_files(&dir.0), before);
    assert!(!names(&dir.0)
        .iter()
        .any(|name| name.starts_with("encrypted-")));
    assert!(free_space(&dir.0).expect("the real one") > 0);
}

/// Runs a conversion that changes the original after `at`, and expects it to be noticed.
fn assert_change_is_noticed(at: Step, change: fn(&Path)) {
    let dir = TempDir::with_test_data("changed");
    let store = MemorySecretStore::new();
    let root = TrialRoot::open(&dir.0, &store).expect("open");
    let result = convert(&root, &store, &confirmed(), |step| {
        if step == at {
            change(&dir.0);
        }
    });
    assert_eq!(code(result), "changed-meanwhile", "{at:?}");
    drop(root);
    let after = readable_files(&dir.0);
    let root = TrialRoot::open(&dir.0, &store).expect("open again");
    assert_eq!(root.form().expect("form"), Form::Readable);
    assert_eq!(readable_files(&dir.0), after, "the newer original stays");
    assert!(store.accounts().is_empty());
    assert!(!dir.0.join(WRITERS_LOCK_FILE).is_dir());
}

#[test]
fn a_change_from_outside_stops_the_conversion() {
    for at in [Step::Copied, Step::Compared] {
        assert_change_is_noticed(at, |dir| {
            fs::write(dir.join(PROJECT_FILE), b"neuer").expect("write")
        });
        assert_change_is_noticed(at, |dir| {
            fs::write(dir.join("images/late.bin"), b"spaet").expect("write")
        });
        assert_change_is_noticed(at, |dir| {
            fs::remove_file(dir.join("images/cover.bin")).expect("remove")
        });
    }
}

#[test]
fn damage_is_said_and_never_read_as_an_empty_project() {
    let (dir, store, root) = encrypted("damaged");
    let Form::Encrypted { folder_id } = root.form().expect("form") else {
        panic!("encrypted");
    };
    let encrypted = dir.0.join(format!("encrypted-{folder_id}"));
    let folder = EncryptedFolder::open(&root, &store).expect("open");

    let (first, second) = (encrypted.join("0.wsr"), encrypted.join("1.wsr"));
    let original = fs::read(&first).expect("file");
    fs::copy(&second, &first).expect("swap");
    let results: Vec<_> = folder.files().map(|path| code(folder.read(path))).collect();
    assert_eq!(results.iter().filter(|code| **code == "damaged").count(), 1);
    fs::write(&first, &original[..original.len() - 1]).expect("cut");
    let results: Vec<_> = folder.files().map(|path| code(folder.read(path))).collect();
    assert_eq!(results.iter().filter(|code| **code == "damaged").count(), 1);

    drop(folder);
    fs::remove_file(encrypted.join("index.wsr")).expect("remove");
    assert_eq!(code(EncryptedFolder::open(&root, &store)), "damaged");
}

#[test]
fn a_lost_or_newer_state_file_never_removes_the_encrypted_copy() {
    let dir = TempDir::with_test_data("state");
    let store = MemorySecretStore::new();
    encrypt(&dir.0, &store);
    let state = dir.0.join("encryption-state.json");
    let original = fs::read(&state).expect("state");
    let before = names(&dir.0);

    fs::write(&state, br#"{"format":2,"something":"else"}"#).expect("write");
    assert_eq!(code(TrialRoot::open(&dir.0, &store)), "newer-format");
    fs::write(&state, br#"{"format":1,"folder_id":"../../elsewhere"}"#).expect("write");
    assert_eq!(code(TrialRoot::open(&dir.0, &store)), "damaged");
    assert_eq!(names(&dir.0), before);

    fs::remove_file(&state).expect("remove");
    assert_eq!(code(TrialRoot::open(&dir.0, &store)), "damaged");
    fs::write(&state, original).expect("write");
    let root = TrialRoot::open(&dir.0, &store).expect("open");
    assert!(EncryptedFolder::open(&root, &store).is_ok());
    assert!(!store.accounts().is_empty());
}

#[test]
fn the_readable_copy_is_shown_with_its_size_and_goes_only_when_asked() {
    let dir = TempDir::with_test_data("aside");
    let before = readable_files(&dir.0);
    let store = MemorySecretStore::new();
    encrypt(&dir.0, &store);
    let root = TrialRoot::open(&dir.0, &store).expect("open");
    let (aside, size) = root.readable_copy().expect("read").expect("there");
    assert_eq!(readable_files(&aside), before);
    assert_eq!(
        size,
        before.values().map(|file| file.len() as u64).sum::<u64>()
    );
    root.delete_readable_copy(&store).expect("deleted");
    assert!(root.readable_copy().expect("read").is_none());
    let folder = EncryptedFolder::open(&root, &store).expect("open");
    assert_eq!(decrypted_files(&folder), before);
}

#[test]
fn the_key_can_be_forgotten_and_the_trial_removed() {
    let dir = TempDir::with_test_data("removed");
    let store = MemorySecretStore::new();
    let root = TrialRoot::open(&dir.0, &store).expect("open");
    assert_eq!(code(root.forget_key(&store)), "not-encrypted");
    drop(root);
    let shown = encrypt(&dir.0, &store);

    let root = TrialRoot::open(&dir.0, &store).expect("open");
    root.forget_key(&store).expect("forgotten");
    assert_eq!(code(EncryptedFolder::open(&root, &store)), "key-missing");
    EncryptedFolder::restore(&root, &store, &shown).expect("restored");
    root.remove(&store).expect("removed");
    assert!(!dir.0.exists());
    assert!(store.accounts().is_empty());
}

#[test]
fn paths_outside_the_three_folders_are_refused() {
    let (_dir, store, root) = encrypted("paths");
    let mut folder = EncryptedFolder::open(&root, &store).expect("open");
    for path in [
        "settings/a",
        "projects",
        "projects/",
        "projects/../a",
        "projects/a\\b",
    ] {
        assert_eq!(
            code(folder.write(path, b"x")),
            "not-a-regular-file",
            "{path}"
        );
    }
    assert_eq!(code(folder.read("projects/unknown")), "io");
}

#[cfg(unix)]
#[test]
fn a_link_is_not_followed() {
    let dir = TempDir::with_test_data("link");
    let store = MemorySecretStore::new();
    std::os::unix::fs::symlink("/etc/hostname", dir.0.join("images/link")).expect("link");
    let root = TrialRoot::open(&dir.0, &store).expect("open");
    let refused = convert(&root, &store, &confirmed(), |_| panic!("no step may run"));
    assert_eq!(code(refused), "not-a-regular-file");
    assert!(store.get("anything").expect("reachable").is_none());
}

#[cfg(unix)]
#[test]
fn a_link_in_place_of_a_whole_folder_is_no_empty_folder() {
    let dir = TempDir::with_test_data("folder-link");
    let store = MemorySecretStore::new();
    let elsewhere = dir.0.with_extension("elsewhere");
    fs::rename(dir.0.join("images"), &elsewhere).expect("moved");
    std::os::unix::fs::symlink(&elsewhere, dir.0.join("images")).expect("link");
    let refused = TrialRoot::open(&dir.0, &store)
        .and_then(|root| convert(&root, &store, &confirmed(), |_| panic!("no step may run")));
    assert!(refused.is_err());
    assert!(!names(&elsewhere).is_empty());
    fs::remove_dir_all(&elsewhere).expect("tidied up");
}

mod regressions {
    use super::*;
    use worldscript_secure_storage::secure_store::SecretStore;
    use worldscript_secure_storage::{
        open, parse_envelope, seal, Key, RecordClass, RecordContext, RecordMeta, SealTarget,
    };

    /// Runs `with` with the key and the name the index of `root` is sealed under.
    fn with_index_key<T>(
        root: &TrialRoot,
        store: &MemorySecretStore,
        with: impl Fn(&Key, RecordContext<'_>) -> T,
    ) -> T {
        let Form::Encrypted { folder_id } = root.form().expect("form") else {
            panic!("encrypted")
        };
        let raw = store.get(&store.accounts()[0]).expect("store");
        let mut raw = raw.expect("test key");
        let context = RecordContext {
            record_class: RecordClass::ProjectMetadata,
            logical_record_id: "reduced/v1/index",
            project_id: Some(&folder_id),
        };
        let key = Key::from_bytes(raw.as_mut_slice().try_into().expect("key size"));
        with(&key, context)
    }

    fn sealed_index(
        root: &TrialRoot,
        store: &MemorySecretStore,
        (record_generation, record_schema): (u64, u32),
        list: &[u8],
    ) -> Vec<u8> {
        with_index_key(root, store, |key, context| {
            let meta = RecordMeta {
                key_epoch: 1,
                record_generation,
                record_schema,
            };
            seal(key, &SealTarget { context, meta }, list).expect("seal test index")
        })
    }

    fn active_copy(root: &TrialRoot) -> std::path::PathBuf {
        let Form::Encrypted { folder_id } = root.form().expect("form") else {
            panic!("encrypted")
        };
        root.dir().join(format!("encrypted-{folder_id}"))
    }

    #[test]
    fn regression_removal_rechecks_contents_before_forgetting_the_key() {
        let (_dir, store, root) = encrypted("unexpected");
        let foreign = root
            .readable_copy()
            .expect("copy")
            .expect("present")
            .0
            .join("projects/foreign");
        fs::create_dir(&foreign).expect("new project");
        fs::write(foreign.join("project.json"), b"foreign").expect("write");
        let result = root.remove(&store);
        assert!(foreign.join("project.json").is_file(), "foreign data lost");
        assert!(!store.accounts().is_empty(), "key lost");
        assert!(result.is_err());
    }

    #[test]
    fn regression_wrong_stored_key_blocks_switch() {
        let dir = TempDir::with_test_data("wrong-stored");
        let store = MemorySecretStore::new();
        let root = TrialRoot::open(&dir.0, &store).expect("open");
        let before = readable_files(&dir.0);
        let result = convert(&root, &store, &confirmed(), |step| {
            if step == Step::Compared {
                store
                    .set(&store.accounts()[0], &[0; 32])
                    .expect("replace in test store");
            }
        });
        assert!(result.is_err(), "switched with an unrelated key");
        assert_eq!(root.form().expect("form"), Form::Readable);
        assert!(readable_files(&dir.0) == before);
    }

    #[test]
    fn regression_retry_really_publishes_the_index() {
        let (dir, store, root) = encrypted("retry");
        let mut folder = EncryptedFolder::open(&root, &store).expect("open");
        let block = active_copy(&root).join("index.part");
        fs::create_dir(&block).expect("block index staging");
        assert!(folder.write("images/retry", b"first").is_err());
        fs::remove_dir(block).expect("unblock index staging");
        folder.write("images/retry", b"second").expect("retry");
        drop(folder);
        drop(root);
        let fresh = TrialRoot::open(&dir.0, &store).expect("reopen");
        let folder = EncryptedFolder::open(&fresh, &store).expect("reopen");
        assert!(folder
            .read("images/retry")
            .is_ok_and(|bytes| bytes == b"second"));
    }

    #[test]
    fn regression_writers_cannot_lose_confirmed_files() {
        let (dir, store, root) = encrypted("two-writers");
        let mut first = EncryptedFolder::open(&root, &store).expect("open");
        let second = EncryptedFolder::open(&root, &store);
        first.write("images/one", b"one").expect("saved one");
        let wrote_two = second.is_ok_and(|mut other| other.write("images/two", b"two").is_ok());
        drop(first);
        drop(root);
        let fresh = TrialRoot::open(&dir.0, &store).expect("reopen");
        let folder = EncryptedFolder::open(&fresh, &store).expect("reopen");
        assert!(folder.read("images/one").is_ok_and(|bytes| bytes == b"one"));
        if wrote_two {
            assert!(folder.read("images/two").is_ok_and(|bytes| bytes == b"two"));
        }
    }

    #[test]
    fn regression_writer_keeps_exclusive_access_until_drop() {
        let (dir, store, root) = encrypted("writer-lock");
        let mut live = EncryptedFolder::open(&root, &store).expect("folder");
        drop(root);
        let second = TrialRoot::open(&dir.0, &store);
        assert!(second.is_err() || live.write("images/stale", b"old").is_err());
        drop(live);
        drop(second);
        assert!(TrialRoot::open(&dir.0, &store).is_ok());
    }

    #[test]
    fn regression_unknown_recovery_profile_is_not_a_typo() {
        let dir = TempDir::with_test_data("profile");
        let store = MemorySecretStore::new();
        let shown = encrypt(&dir.0, &store);
        let root = TrialRoot::open(&dir.0, &store).expect("open");
        let path = active_copy(&root).join("recovery.wsrp");
        let mut bytes = fs::read(&path).expect("read");
        bytes[8..12].copy_from_slice(&u32::MAX.to_be_bytes());
        fs::write(&path, &bytes).expect("unsupported profile");
        let fresh = MemorySecretStore::new();
        assert_eq!(
            code(EncryptedFolder::restore(&root, &fresh, &shown)),
            "newer-format"
        );
        assert!(fresh.accounts().is_empty());
        assert!(fs::read(path).expect("preserved") == bytes);
    }

    #[test]
    fn regression_an_old_file_under_the_new_index_is_not_a_whole_rollback() {
        let (_dir, store, root) = encrypted("mixed-state");
        let copy = active_copy(&root);
        let mut folder = EncryptedFolder::open(&root, &store).expect("folder");
        let old = fs::read(copy.join("0.wsr")).expect("first image");
        folder.write("images/cover.bin", b"updated").expect("save");
        drop(folder);
        let current = names(&copy)
            .into_iter()
            .filter_map(|n| n.strip_suffix(".wsr")?.parse::<u64>().ok())
            .max()
            .expect("content");
        let changed = if fs::read(copy.join("0.wsr")).is_ok_and(|bytes| bytes != old) {
            0
        } else {
            current
        };
        fs::write(copy.join(format!("{changed}.wsr")), old).expect("replace just the image");
        let read = EncryptedFolder::open(&root, &store).and_then(|f| f.read("images/cover.bin"));
        assert_eq!(code(read), "damaged");
    }

    #[test]
    fn regression_removal_refuses_a_late_unknown_file() {
        let (_dir, store, root) = encrypted("foreign-file");
        let file = root.dir().join("unrelated");
        fs::write(&file, b"unknown").expect("external file");
        assert_eq!(code(root.remove(&store)), "not-test-data");
        assert!(file.is_file() && !store.accounts().is_empty());
    }

    #[test]
    fn regression_future_index_schema_is_preserved_and_refused() {
        let (_dir, store, root) = encrypted("schema");
        let bytes = sealed_index(&root, &store, (2, 2), br#"{"next":0,"files":{}}"#);
        let path = active_copy(&root).join("index.wsr");
        fs::write(&path, &bytes).expect("future index");
        assert_eq!(code(EncryptedFolder::open(&root, &store)), "newer-format");
        assert!(fs::read(path).expect("preserved") == bytes);
    }
    #[test]
    fn regression_a_save_cut_off_by_the_end_of_the_process_does_not_block_later_saves() {
        let (_dir, store, root) = encrypted("cut-save");
        let copy = active_copy(&root);
        // What is there when the process ends while the new list is written.
        let list = fs::read(copy.join("index.wsr")).expect("list");
        fs::write(copy.join("index.part"), &list[..list.len() / 2]).expect("cut off");
        let mut folder = EncryptedFolder::open(&root, &store).expect("the old list counts");
        folder.write("images/later", b"later").expect("saved");
        drop(folder);
        let folder = EncryptedFolder::open(&root, &store).expect("reopen");
        assert!(folder.read("images/later").is_ok_and(|b| b == b"later"));
        assert!(!copy.join("index.part").exists());
    }

    #[test]
    fn regression_a_state_cut_off_while_staged_is_removed_only_when_nothing_was_built_on_it() {
        let dir = TempDir::with_test_data("cut-state");
        let store = MemorySecretStore::new();
        let staged = dir.0.join("encryption-state.part");
        for cut in ["", "{\"format\":", "{\"format\":1,\"folder_id\":\"0a"] {
            fs::write(&staged, cut).expect("cut off");
            let root = TrialRoot::open(&dir.0, &store).expect("opens");
            assert_eq!(root.form().expect("form"), Form::Readable);
            assert!(!staged.exists());
        }
        for foreign in [
            "a letter",
            "{\"format\":1}",
            "{\"format\":1,\"folder_id\":\"a letter",
        ] {
            fs::write(&staged, foreign).expect("foreign");
            assert_eq!(code(TrialRoot::open(&dir.0, &store)), "damaged");
            assert!(fs::read(&staged).is_ok_and(|kept| kept == foreign.as_bytes()));
        }
        // With a copy beside it, nobody can say whether that copy counts.
        let copy = dir.0.join("encrypted-unknown");
        fs::create_dir(&copy).expect("copy");
        fs::write(&staged, "").expect("cut off");
        assert_eq!(code(TrialRoot::open(&dir.0, &store)), "damaged");
        assert!(copy.is_dir() && staged.is_file());
    }

    #[test]
    fn regression_an_unfinished_copy_with_a_foreign_file_is_kept() {
        let dir = TempDir::with_test_data("foreign-in-copy");
        let store = MemorySecretStore::new();
        let root = TrialRoot::open(&dir.0, &store).expect("open");
        let failed = convert(&root, &store, &confirmed(), |step| {
            if step == Step::Compared {
                fs::write(dir.0.join("images/late"), b"late").expect("stops the conversion");
            }
        });
        assert_eq!(code(failed), "changed-meanwhile");
        drop(root);
        let copy = names(&dir.0)
            .into_iter()
            .find(|name| name.starts_with("encrypted-"))
            .expect("copy");
        let foreign = dir.0.join(copy).join("7000.wsr");
        fs::write(&foreign, b"a letter").expect("foreign");
        assert_eq!(code(TrialRoot::open(&dir.0, &store)), "not-test-data");
        assert!(fs::read(&foreign).is_ok_and(|bytes| bytes == b"a letter"));
    }
    #[test]
    fn regression_an_index_that_never_took_its_place_does_not_block_deleting() {
        let (dir, store, root) = encrypted("staged-index");
        let copy = active_copy(&root);
        fs::copy(copy.join("index.wsr"), copy.join("index.part")).expect("staged");
        root.delete_readable_copy(&store).expect("deleted");
        assert!(!copy.join("index.part").exists());
        root.remove(&store).expect("removed");
        assert!(!dir.0.exists());
    }

    #[test]
    fn regression_a_staged_index_goes_only_when_it_is_ours() {
        let (_dir, store, root) = encrypted("staged-newer");
        let copy = active_copy(&root);
        let staged = copy.join("index.part");
        let newer = sealed_index(&root, &store, (2, 2), b"{}");
        let cut = newer[..newer.len() - 1].to_vec();
        let other_record = fs::read(copy.join("0.wsr")).expect("a complete record");
        for (bytes, answer) in [
            (newer, "newer-format"),
            (cut, "newer-format"),
            (other_record, "not-test-data"),
            (b"a letter".to_vec(), "not-test-data"),
        ] {
            fs::write(&staged, &bytes).expect("staged");
            assert_eq!(code(EncryptedFolder::open(&root, &store)), answer);
            assert_eq!(code(root.delete_readable_copy(&store)), answer);
            assert!(fs::read(&staged).is_ok_and(|kept| kept == bytes));
        }
        assert!(root.readable_copy().expect("read").is_some());
    }

    #[test]
    fn regression_an_unfinished_copy_in_a_newer_format_is_kept() {
        // File, where the format is said, what is there instead.
        for (file, at) in [
            ("index.wsr", 4),
            ("index.wsr", 8),
            ("0.wsr", 28),
            ("recovery.wsrp", 4),
            ("recovery.wsrp", 8),
        ] {
            let dir = TempDir::with_test_data("newer-unfinished");
            let store = MemorySecretStore::new();
            let root = TrialRoot::open(&dir.0, &store).expect("open");
            let failed = convert(&root, &store, &confirmed(), |step| {
                if step == Step::Compared {
                    fs::write(dir.0.join("images/late"), b"late").expect("stops the conversion");
                }
            });
            assert_eq!(code(failed), "changed-meanwhile");
            drop(root);
            let copy = names(&dir.0)
                .into_iter()
                .find(|name| name.starts_with("encrypted-"))
                .expect("copy");
            let path = dir.0.join(copy).join(file);
            let original = fs::read(&path).expect("read");
            let mut newer = original.clone();
            newer[at..at + 4].copy_from_slice(&2u32.to_be_bytes());
            // Complete, and cut off after the place that names the format.
            for bytes in [newer.clone(), newer[..at + 4].to_vec()] {
                fs::write(&path, &bytes).expect("write");
                let refused = code(TrialRoot::open(&dir.0, &store));
                assert_eq!(refused, "newer-format", "{file} at {at}");
                assert!(fs::read(&path).is_ok_and(|kept| kept == bytes));
                assert!(!store.accounts().is_empty(), "key lost");
            }
            // The same file cut off in our own format is what an ended process leaves.
            fs::write(&path, &original[..at + 2]).expect("write");
            TrialRoot::open(&dir.0, &store).expect("cleaned up");
            assert!(!path.exists() && store.accounts().is_empty());
        }
    }

    #[test]
    fn regression_an_empty_folder_does_not_block_deleting() {
        let dir = TempDir::with_test_data("empty-folder");
        let empty = "projects/encryption-trial-1/empty";
        fs::create_dir(dir.0.join(empty)).expect("empty folder");
        let store = MemorySecretStore::new();
        encrypt(&dir.0, &store);
        let root = TrialRoot::open(&dir.0, &store).expect("open");
        let aside = root.readable_copy().expect("read").expect("there").0;
        assert!(aside.join(empty).is_dir());
        fs::create_dir(aside.join("projects/later")).expect("a folder of somebody else");
        assert_eq!(code(root.delete_readable_copy(&store)), "not-test-data");
        fs::remove_dir(aside.join("projects/later")).expect("gone again");
        fs::remove_dir(aside.join(empty)).expect("gone");
        fs::write(aside.join(empty), b"a letter").expect("a file in its place");
        assert_eq!(code(root.delete_readable_copy(&store)), "not-test-data");
        assert!(aside.join(empty).is_file());
        fs::remove_file(aside.join(empty)).expect("gone");
        fs::create_dir(aside.join(empty)).expect("there again");
        root.delete_readable_copy(&store).expect("deleted");
        root.remove(&store).expect("removed");
        assert!(!dir.0.exists());

        assert_change_is_noticed(Step::Compared, |dir| {
            fs::create_dir(dir.join("images/late")).expect("folder")
        });
    }

    #[test]
    fn regression_the_record_of_a_failed_save_does_not_block_deleting() {
        let (dir, store, root) = encrypted("failed-save");
        let copy = active_copy(&root);
        let numbered = |name: &String| {
            name.strip_suffix(".wsr")
                .is_some_and(|n| n.parse::<u64>().is_ok())
        };
        let next = names(&copy).iter().filter(|name| numbered(name)).count();
        let record = fs::read(copy.join("0.wsr")).expect("record");
        fs::write(copy.join(format!("{next}.wsr")), &record[..60]).expect("cut off save");
        let mut folder = EncryptedFolder::open(&root, &store).expect("open");
        folder.write("images/later", b"later").expect("saved");
        drop(folder);
        fs::write(copy.join(format!("{}.wsr", next + 2)), &record).expect("failed save");
        let far = copy.join("7000.wsr");
        fs::write(&far, &record).expect("not from a save");
        assert_eq!(code(root.delete_readable_copy(&store)), "not-test-data");
        fs::remove_file(far).expect("gone");
        root.delete_readable_copy(&store).expect("deleted");
        root.remove(&store).expect("removed");
        assert!(!dir.0.exists());
    }

    #[test]
    fn regression_data_on_its_way_out_goes_only_when_it_was_checked() {
        let (dir, store, root) = encrypted("discarded");
        let (aside, _) = root.readable_copy().expect("read").expect("there");
        let copy = active_copy(&root);
        let id = copy.to_string_lossy().rsplit('-').next().map(str::to_owned);
        let discarded = dir.0.join(format!("discarded-{}", id.expect("id")));
        fs::create_dir(&discarded).expect("discarded");
        // An interrupted deletion: the checked copy lies there, and a part of it is gone.
        fs::rename(&aside, discarded.join("readable")).expect("moved");
        let file = readable_files(&discarded.join("readable"))
            .into_keys()
            .next();
        fs::remove_file(discarded.join("readable").join(file.expect("file"))).expect("deleted");
        for foreign in ["readable/images/late", "late"] {
            let foreign = discarded.join(foreign);
            fs::write(&foreign, b"a letter").expect("foreign");
            assert_eq!(code(root.delete_readable_copy(&store)), "not-test-data");
            assert!(fs::read(&foreign).is_ok_and(|bytes| bytes == b"a letter"));
            fs::remove_file(foreign).expect("gone");
        }
        root.delete_readable_copy(&store).expect("the rest goes");
        assert!(!discarded.exists());
        // The same for the encrypted copy, whose key may be gone already.
        fs::create_dir(&discarded).expect("discarded");
        fs::rename(&copy, discarded.join("encrypted")).expect("moved");
        let foreign = discarded.join("encrypted/letter.txt");
        fs::write(&foreign, b"a letter").expect("foreign");
        drop(root);
        let refused = TrialRoot::open(&dir.0, &store).and_then(|root| root.remove(&store));
        assert_eq!(code(refused), "not-test-data");
        assert!(foreign.is_file());
    }

    #[test]
    fn regression_removal_goes_on_after_the_key_store_failed() {
        let dir = TempDir::with_test_data("retry-removal");
        let store = MemorySecretStore::new();
        encrypt(&dir.0, &store);
        let open = || TrialRoot::open(&dir.0, &store).expect("open");
        store.set_read_only(true);
        assert_eq!(code(open().remove(&store)), "key-store");
        assert_eq!(code(open().remove(&store)), "key-store");
        store.set_read_only(false);
        let late = dir.0.join("unrelated");
        fs::write(&late, b"unknown").expect("external file");
        assert_eq!(code(open().remove(&store)), "not-test-data");
        assert!(late.is_file() && !store.accounts().is_empty());
        fs::remove_file(late).expect("gone again");
        open().remove(&store).expect("removed");
        assert!(!dir.0.exists() && store.accounts().is_empty());
    }

    #[test]
    fn regression_removal_goes_on_wherever_it_ended() {
        for left in 0..=6 {
            let (dir, store, root) = encrypted("cut-removal");
            let copy = active_copy(&root);
            let name = copy.file_name().expect("name").to_string_lossy();
            let discarded = dir.0.join(name.replace("encrypted-", "discarded-"));
            root.delete_readable_copy(&store).expect("deleted");
            root.forget_key(&store).expect("forgotten");
            drop(root);
            // The steps of a removal in their order; the process ended after `left` of them.
            fs::create_dir(&discarded).expect("discarded");
            fs::rename(&copy, discarded.join("encrypted")).expect("moved");
            let mut steps = vec![dir.0.join("writers.lock"), discarded];
            steps.extend(FOLDERS.map(|folder| dir.0.join(folder)));
            steps.push(dir.0.join("encryption-state.json"));
            for step in steps.iter().take(left) {
                let gone = fs::remove_file(step).or_else(|_| fs::remove_dir_all(step));
                gone.expect("removed");
            }
            let root = TrialRoot::open(&dir.0, &store).expect("open");
            root.remove(&store).expect("goes on");
            assert!(!dir.0.exists(), "{left}");
        }
    }

    #[test]
    fn regression_the_last_generation_is_not_used_twice() {
        let (_dir, store, root) = encrypted("generation");
        let path = active_copy(&root).join("index.wsr");
        let bytes = fs::read(&path).expect("index");
        let list = with_index_key(&root, &store, |key, context| {
            open(key, &context, &parse_envelope(&bytes).expect("parse")).expect("list")
        });
        let last = sealed_index(&root, &store, (u64::MAX - 1, 1), &list);
        fs::write(&path, &last).expect("write");
        let mut folder = EncryptedFolder::open(&root, &store).expect("open");
        assert_eq!(code(folder.write("images/one", b"one")), "invalid-record");
        assert!(fs::read(path).is_ok_and(|kept| kept == last));
    }

    #[cfg(unix)]
    #[test]
    fn regression_a_link_in_place_of_the_readable_copy_moves_nothing() {
        let (dir, store, root) = encrypted("aside-link");
        let aside = root.readable_copy().expect("read").expect("there").0;
        drop(root);
        // As if the process had ended right after the switch, and somebody else had put a link there.
        let elsewhere = TempDir::new("elsewhere");
        fs::create_dir(&elsewhere.0).expect("folder");
        for folder in FOLDERS {
            fs::remove_file(dir.0.join(folder)).expect("placeholder");
            fs::rename(aside.join(folder), dir.0.join(folder)).expect("moved back");
        }
        fs::remove_dir(&aside).expect("empty");
        std::os::unix::fs::symlink(&elsewhere.0, &aside).expect("link");
        let before = readable_files(&dir.0);
        assert_eq!(code(TrialRoot::open(&dir.0, &store)), "not-test-data");
        assert!(names(&elsewhere.0).is_empty());
        assert_eq!(readable_files(&dir.0), before);
        fs::remove_file(&aside).expect("the link goes");
        TrialRoot::open(&dir.0, &store).expect("finished");
        assert_eq!(readable_files(&aside), before);
    }

    #[cfg(unix)]
    #[test]
    fn regression_a_link_in_place_of_the_encrypted_copy_is_refused() {
        let dir = TempDir::with_test_data("copy-link");
        let store = MemorySecretStore::new();
        let shown = encrypt(&dir.0, &store);
        let root = TrialRoot::open(&dir.0, &store).expect("open");
        let copy = active_copy(&root);
        let elsewhere = TempDir::new("copy-elsewhere");
        fs::rename(&copy, &elsewhere.0).expect("moved out");
        fs::write(elsewhere.0.join("index.part"), b"").expect("a cut off save");
        std::os::unix::fs::symlink(&elsewhere.0, &copy).expect("link");
        let before = names(&elsewhere.0);
        assert_eq!(code(EncryptedFolder::open(&root, &store)), "not-test-data");
        let restored = EncryptedFolder::restore(&root, &store, &shown);
        assert_eq!(code(restored), "not-test-data");
        drop(root);
        assert_eq!(code(TrialRoot::open(&dir.0, &store)), "not-test-data");
        assert_eq!(names(&elsewhere.0), before);
    }

    #[test]
    fn regression_a_foreign_file_where_the_old_lock_goes_is_kept() {
        let dir = TempDir::with_test_data("lock-before");
        let store = MemorySecretStore::new();
        let foreign = dir.0.join("writers.lock-before");
        let is_kept = || fs::read(&foreign).is_ok_and(|bytes| bytes == b"a letter");
        let open = || TrialRoot::open(&dir.0, &store);
        fs::write(&foreign, b"a letter").expect("foreign");
        let root = open().expect("readable");
        assert_eq!(
            code(convert(&root, &store, &confirmed(), |_| {})),
            "not-test-data"
        );
        assert_eq!(root.form().expect("form"), Form::Readable);
        drop(root);
        assert!(is_kept() && open().is_ok());
        fs::remove_file(&foreign).expect("gone");

        // It can also come while a conversion runs, or long after one.
        let root = open().expect("readable");
        let late = convert(&root, &store, &confirmed(), |step| {
            if step == Step::Compared {
                fs::write(&foreign, b"a letter").expect("foreign");
            }
        });
        assert_eq!(code(late), "not-test-data");
        drop(root);
        assert_eq!(code(open()), "not-test-data");
        assert!(is_kept());
        fs::remove_file(&foreign).expect("gone");
        encrypt(&dir.0, &store);
        fs::write(&foreign, b"a letter").expect("foreign");
        assert_eq!(code(open()), "not-test-data");
        assert!(is_kept());
    }
}

//! A trial folder with a little of everything a real one holds.
#![allow(dead_code)]

use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};

use worldscript_encryption_trial::{EncryptedFolder, TrialRoot, FOLDERS};

pub const PROJECT: &str = "encryption-trial-1";
pub const TEXT: &str = r#"{"id":"encryption-trial-1","title":"Über den Fluss","text":"Ein Satz, den niemand lesen soll."}"#;

/// A folder of its own under the temporary directory, removed at the end of the test.
pub struct TempDir(pub PathBuf);

impl TempDir {
    pub fn new(label: &str) -> Self {
        static NEXT: AtomicU32 = AtomicU32::new(0);
        let number = NEXT.fetch_add(1, Ordering::Relaxed);
        let name = format!(
            "ws-encryption-trial-{label}-{}-{number}",
            std::process::id()
        );
        TempDir(std::env::temp_dir().join(name))
    }

    pub fn with_test_data(label: &str) -> Self {
        let dir = Self::new(label);
        TrialRoot::create(&dir.0, PROJECT, TEXT).expect("a new trial folder");
        for (path, content) in [
            (
                "projects/encryption-trial-1/binder/notes.txt",
                &b"Notizen"[..],
            ),
            ("projects/encryption-trial-1/empty.txt", &b""[..]),
            ("snapshots/1700000000000.snap", &b"eine Version"[..]),
            ("images/cover.bin", &[0u8, 255, 1, 254][..]),
        ] {
            let path = dir.0.join(path);
            fs::create_dir_all(path.parent().expect("inside")).expect("folder");
            fs::write(path, content).expect("test file");
        }
        dir
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

pub type Files = BTreeMap<String, Vec<u8>>;

/// Every readable file of the three folders below `dir`.
pub fn readable_files(dir: &Path) -> Files {
    let mut files = Files::new();
    for folder in FOLDERS {
        collect(dir, folder, &mut files);
    }
    files
}

fn collect(dir: &Path, folder: &str, files: &mut Files) {
    for entry in fs::read_dir(dir.join(folder)).expect("a folder") {
        let entry = entry.expect("an entry");
        let path = format!("{folder}/{}", entry.file_name().to_string_lossy());
        if entry.path().is_dir() {
            collect(dir, &path, files);
        } else {
            files.insert(path, fs::read(entry.path()).expect("a file"));
        }
    }
}

pub fn decrypted_files(folder: &EncryptedFolder) -> Files {
    let read = |path: &str| (path.to_owned(), folder.read(path).expect("a readable file"));
    folder.files().map(read).collect()
}

/// Names in the trial folder itself.
pub fn names(dir: &Path) -> Vec<String> {
    let entries = fs::read_dir(dir).expect("the trial folder");
    let name = |entry: io::Result<fs::DirEntry>| entry.expect("an entry").file_name();
    let mut names: Vec<_> = entries
        .map(|e| name(e).to_string_lossy().into_owned())
        .collect();
    names.sort();
    names
}

/// The one encrypted copy in `dir`, finished or not.
pub fn encrypted_copy(dir: &Path) -> PathBuf {
    let all = names(dir);
    let copy = all.iter().find(|name| name.starts_with("encrypted-"));
    dir.join(copy.expect("an encrypted copy"))
}

pub fn enough_space(_: &Path) -> io::Result<u64> {
    Ok(u64::MAX)
}

/// Copies `from` to `to`, as a person would copy the folder to another computer.
pub fn copy_dir(from: &Path, to: &Path) {
    fs::create_dir_all(to).expect("target");
    for entry in fs::read_dir(from).expect("source") {
        let entry = entry.expect("an entry");
        let target = to.join(entry.file_name());
        if entry.path().is_dir() {
            copy_dir(&entry.path(), &target);
        } else {
            fs::copy(entry.path(), target).expect("copy");
        }
    }
}

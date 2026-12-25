//! The folder a trial works on, and which copy of the data in it counts.

use std::fs::{self, File, OpenOptions, TryLockError};
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use worldscript_secure_storage::secure_store::SecretStore;
use worldscript_secure_storage::InstallationScopeId;

use crate::disk;
use crate::error::TrialError;
use crate::keys::FileKey;

/// The folders of the app data that hold the writer's work.
pub const FOLDERS: [&str; 3] = ["projects", "snapshots", "images"];
/// Every project of a trial is named like this; any other name is refused.
pub const TEST_PROJECT_PREFIX: &str = "encryption-trial-";
/// The lock every version since 1.29.7 needs before it reads or writes
/// (`WRITERS_LOCK_FILE` in `src-tauri/src/instance_lock.rs`).
pub const WRITERS_LOCK_FILE: &str = "writers.lock";

const MARKER_FILE: &str = "ENCRYPTION-TRIAL.txt";
const MARKER: &str = "This folder holds test data for the encryption trial of WorldScript Studio. No real projects.\n";
const TRIAL_LOCK_FILE: &str = "encryption.lock";
const STATE_FILE: &str = "encryption-state.json";
const STATE_FORMAT: u32 = 1;
const ENCRYPTED_PREFIX: &str = "encrypted-";
const PLAIN_PREFIX: &str = "readable-before-";
const MOVED_AWAY: &str =
    "This folder is encrypted. Please open it with a newer version of WorldScript Studio.\n";

/// Which form of the data counts.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Form {
    Readable,
    Encrypted { folder_id: String },
}

/// The one small file whose replacement is the switch.
#[derive(Serialize, Deserialize)]
struct State {
    format: u32,
    folder_id: String,
}

/// Only the version, so a newer file is recognized whatever else is in it.
#[derive(Deserialize)]
struct StateFormat {
    format: u32,
}

/// A folder with test data that this process alone has open.
#[derive(Debug)]
pub struct TrialRoot {
    dir: PathBuf,
    // Held until the root is dropped: the operating system lets go of it when the process ends.
    _lock: File,
}

impl TrialRoot {
    /// Makes a new trial folder with one test project. A folder that already holds something is
    /// refused.
    pub fn create(dir: &Path, project: &str, project_json: &str) -> Result<(), TrialError> {
        fs::create_dir_all(dir)?;
        let empty = fs::read_dir(dir)?.next().is_none();
        if !empty || !is_test_project(project) {
            return Err(TrialError::NotTestData);
        }
        for folder in FOLDERS {
            fs::create_dir(dir.join(folder))?;
        }
        let project_dir = dir.join(FOLDERS[0]).join(project);
        fs::create_dir(&project_dir)?;
        disk::create(&project_dir.join("project.json"), project_json.as_bytes())?;
        Ok(disk::create(&dir.join(MARKER_FILE), MARKER.as_bytes())?)
    }

    /// Opens a trial folder and brings an interrupted conversion to an end: before the switch the
    /// unfinished copy goes away, after it the old folders move aside.
    pub fn open(dir: &Path, store: &impl SecretStore) -> Result<Self, TrialError> {
        let marker = disk::is_dir(dir)?
            && fs::read(dir.join(MARKER_FILE)).is_ok_and(|text| text == MARKER.as_bytes());
        if !marker {
            return Err(TrialError::NotTestData);
        }
        let root = TrialRoot {
            dir: dir.to_owned(),
            _lock: hold(&dir.join(TRIAL_LOCK_FILE))?,
        };
        match root.form()? {
            Form::Readable => root.remove_unfinished(store)?,
            Form::Encrypted { folder_id } => root.finish(&folder_id)?,
        }
        Ok(root)
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    pub fn form(&self) -> Result<Form, TrialError> {
        let text = match fs::read(self.dir.join(STATE_FILE)) {
            Ok(text) => text,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Form::Readable),
            Err(error) => return Err(error.into()),
        };
        let damaged = |_| TrialError::Damaged(STATE_FILE.to_owned());
        let StateFormat { format } = serde_json::from_slice(&text).map_err(damaged)?;
        if format != STATE_FORMAT {
            return Err(TrialError::NewerFormat);
        }
        let State { folder_id, .. } = serde_json::from_slice(&text).map_err(damaged)?;
        // The name becomes part of a path, so only the exact form this module writes is taken.
        InstallationScopeId::parse(&folder_id)
            .map_err(|_| TrialError::Damaged(STATE_FILE.to_owned()))?;
        Ok(Form::Encrypted { folder_id })
    }

    /// The readable folders set aside by the conversion and their size, or `None` once deleted.
    pub fn readable_copy(&self) -> Result<Option<(PathBuf, u64)>, TrialError> {
        let Form::Encrypted { folder_id } = self.form()? else {
            return Ok(None);
        };
        let dir = self.readable_dir(&folder_id);
        if !disk::is_dir(&dir)? {
            return Ok(None);
        }
        let size = size_of(&dir, &files_in(&dir)?)?;
        Ok(Some((dir, size)))
    }

    /// Deletes the readable folders set aside, when the writer says so.
    pub fn delete_readable_copy(&self) -> Result<(), TrialError> {
        match self.readable_copy()? {
            Some((dir, _)) => Ok(fs::remove_dir_all(dir)?),
            None => Ok(()),
        }
    }

    /// Takes the key of this folder out of the key store, as if the folder came to a new computer.
    pub fn forget_key(&self, store: &impl SecretStore) -> Result<(), TrialError> {
        match self.form()? {
            Form::Encrypted { folder_id } => FileKey::forget(store, &folder_id),
            Form::Readable => Err(TrialError::NotEncrypted),
        }
    }

    /// Deletes the whole trial folder and its key. Opening it proved that it holds test data only.
    pub fn remove(self, store: &impl SecretStore) -> Result<(), TrialError> {
        if let Form::Encrypted { folder_id } = self.form()? {
            FileKey::forget(store, &folder_id)?;
        }
        let TrialRoot { dir, _lock } = self;
        // Windows deletes no folder with an open file in it.
        drop(_lock);
        Ok(fs::remove_dir_all(dir)?)
    }

    pub(crate) fn encrypted_dir(&self, folder_id: &str) -> PathBuf {
        self.dir.join(format!("{ENCRYPTED_PREFIX}{folder_id}"))
    }

    fn readable_dir(&self, folder_id: &str) -> PathBuf {
        self.dir.join(format!("{PLAIN_PREFIX}{folder_id}"))
    }

    /// Refuses unless every project is a test project.
    pub(crate) fn check_test_projects(&self) -> Result<(), TrialError> {
        for entry in fs::read_dir(self.dir.join(FOLDERS[0]))? {
            if !entry?.file_name().to_str().is_some_and(is_test_project) {
                return Err(TrialError::NotTestData);
            }
        }
        Ok(())
    }

    /// Takes the lock older versions need, so none of them has the folder open.
    pub(crate) fn hold_writers_lock(&self) -> Result<File, TrialError> {
        hold(&self.dir.join(WRITERS_LOCK_FILE))
    }

    /// Puts a folder in the place of `writers.lock`. Versions since 1.29.7 cannot open it then and
    /// refuse to start with their own message, before they look for projects. `held` stays locked.
    pub(crate) fn shut_out_older_versions(&self, held: &File) -> Result<(), TrialError> {
        debug_assert!(held.metadata().is_ok_and(|held| held.is_file()));
        let lock = self.dir.join(WRITERS_LOCK_FILE);
        fs::rename(&lock, lock.with_extension("lock-before"))?;
        fs::create_dir(&lock)?;
        Ok(disk::sync_dir(&self.dir)?)
    }

    pub(crate) fn stage_switch(&self, folder_id: &str) -> Result<(), TrialError> {
        let state = State {
            format: STATE_FORMAT,
            folder_id: folder_id.to_owned(),
        };
        let text = serde_json::to_vec(&state).map_err(io::Error::from)?;
        Ok(disk::stage(&self.dir.join(STATE_FILE), &text)?)
    }

    /// The only moment that counts: before it the readable folders are the data, after it the copy.
    pub(crate) fn switch(&self) -> Result<(), TrialError> {
        Ok(disk::promote(&self.dir.join(STATE_FILE))?)
    }

    /// Moves the readable folders aside and leaves a file in the place of each, so that versions
    /// before 1.29.7, which know no `writers.lock`, can neither find nor make projects there.
    pub(crate) fn finish(&self, folder_id: &str) -> Result<(), TrialError> {
        for folder in FOLDERS {
            self.move_aside(folder_id, folder)?;
        }
        remove_if_there(
            &self
                .dir
                .join(WRITERS_LOCK_FILE)
                .with_extension("lock-before"),
        )
    }

    pub(crate) fn move_aside(&self, folder_id: &str, folder: &str) -> Result<(), TrialError> {
        let here = self.dir.join(folder);
        let aside = self.readable_dir(folder_id);
        if disk::is_dir(&here)? {
            fs::create_dir_all(&aside)?;
            let target = aside.join(folder);
            if disk::exists(&target)? {
                // Something made the folder anew. Neither of the two is ours to drop.
                return Err(TrialError::ChangedMeanwhile(folder.to_owned()));
            }
            fs::rename(&here, &target)?;
            disk::sync_dir(&aside)?;
        }
        if !disk::exists(&here)? {
            disk::create(&here, MOVED_AWAY.as_bytes())?;
        }
        Ok(())
    }

    /// Before the switch only the unfinished copy, its key and the shut-out are ours to remove.
    fn remove_unfinished(&self, store: &impl SecretStore) -> Result<(), TrialError> {
        for folder in FOLDERS {
            // A folder that was moved aside means the switch happened and its file got lost. The
            // encrypted copy may then be the only one, so nothing is removed.
            if !disk::is_dir(&self.dir.join(folder))? {
                return Err(TrialError::Damaged(STATE_FILE.to_owned()));
            }
        }
        for entry in fs::read_dir(&self.dir)? {
            let entry = entry?;
            let name = entry.file_name();
            let folder_id = name
                .to_str()
                .and_then(|name| name.strip_prefix(ENCRYPTED_PREFIX));
            let Some(folder_id) = folder_id.filter(|id| InstallationScopeId::parse(id).is_ok())
            else {
                continue;
            };
            // A key store that does not answer must not keep the readable projects closed. The key
            // that stays behind opens nothing any more.
            let _ = FileKey::forget(store, folder_id);
            fs::remove_dir_all(entry.path())?;
        }
        remove_if_there(&self.dir.join(STATE_FILE).with_extension("part"))?;
        let lock = self.dir.join(WRITERS_LOCK_FILE);
        if disk::is_dir(&lock)? {
            fs::remove_dir(&lock)?;
        }
        remove_if_there(&lock.with_extension("lock-before"))
    }
}

fn is_test_project(name: &str) -> bool {
    name.strip_prefix(TEST_PROJECT_PREFIX)
        .is_some_and(|rest| !rest.is_empty() && rest.bytes().all(|b| b.is_ascii_alphanumeric()))
}

/// Every file of the three folders in `dir`, sorted like the list of the encrypted folder.
pub(crate) fn files_in(dir: &Path) -> Result<Vec<String>, TrialError> {
    let mut files = Vec::new();
    for folder in FOLDERS {
        files.extend(disk::files_below(dir, folder)?);
    }
    files.sort();
    Ok(files)
}

pub(crate) fn size_of(dir: &Path, files: &[String]) -> Result<u64, TrialError> {
    files.iter().try_fold(0u64, |sum, path| {
        Ok(sum.saturating_add(fs::metadata(dir.join(path))?.len()))
    })
}

fn remove_if_there(path: &Path) -> Result<(), TrialError> {
    match fs::remove_file(path) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error.into()),
        _ => Ok(()),
    }
}

/// Holds an exclusive lock on `path` for as long as the returned file lives.
fn hold(path: &Path) -> Result<File, TrialError> {
    let mut options = OpenOptions::new();
    let file = options
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(path)?;
    match file.try_lock() {
        Ok(()) => Ok(file),
        Err(TryLockError::WouldBlock) => Err(TrialError::OpenElsewhere),
        Err(TryLockError::Error(error)) => Err(error.into()),
    }
}

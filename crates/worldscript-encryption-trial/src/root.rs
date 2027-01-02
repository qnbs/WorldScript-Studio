//! The folder a trial works on, and which copy of the data in it counts.

use std::fs::{self, File, OpenOptions, TryLockError};
use std::io;
use std::path::{Path, PathBuf};
use std::rc::Rc;

use serde::{Deserialize, Serialize};
use worldscript_secure_storage::secure_store::SecretStore;
use worldscript_secure_storage::InstallationScopeId;

use crate::disk::{self, remove_if_there};
use crate::error::TrialError;
use crate::folder::EncryptedFolder;
use crate::keys::FileKey;
use crate::records::FOLDERS;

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
/// Checked data on its way out. One rename puts it here, so an interrupted deletion can go on.
const DISCARDED_PREFIX: &str = "discarded-";
const DISCARDED_READABLE: &str = "readable";
const DISCARDED_ENCRYPTED: &str = "encrypted";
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
    _lock: Rc<File>,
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
            _lock: Rc::new(hold(&dir.join(TRIAL_LOCK_FILE))?),
        };
        match root.form()? {
            Form::Readable if root.only_marker_left() => {}
            Form::Readable => match root.remove_unfinished(store) {
                // The readable data is whole. The next conversion or opening asks the store again.
                Err(TrialError::KeyStore(_)) => {}
                done => done?,
            },
            Form::Encrypted { folder_id } => {
                root.own_encrypted_dir(&folder_id)?;
                root.finish(&folder_id)?;
            }
        }
        Ok(root)
    }

    // Rc keeps the OS lock alive past the root handle and prevents racing admissions across threads.
    pub(crate) fn writer(&self) -> Result<Rc<File>, TrialError> {
        if Rc::strong_count(&self._lock) != 1 {
            return Err(TrialError::OpenElsewhere);
        }
        Ok(Rc::clone(&self._lock))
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
        Ok(Form::Encrypted {
            folder_id: Self::state_id(&text)?,
        })
    }

    fn state_id(text: &[u8]) -> Result<String, TrialError> {
        let damaged = |_| TrialError::Damaged(STATE_FILE.to_owned());
        let StateFormat { format } = serde_json::from_slice(text).map_err(damaged)?;
        if format != STATE_FORMAT {
            return Err(TrialError::NewerFormat);
        }
        let State { folder_id, .. } = serde_json::from_slice(text).map_err(damaged)?;
        // The name becomes part of a path, so only the exact form this module writes is taken.
        InstallationScopeId::parse(&folder_id)
            .map_err(|_| TrialError::Damaged(STATE_FILE.to_owned()))?;
        Ok(folder_id)
    }

    /// The readable folders set aside by the conversion and their size, or `None` once deleted. What an
    /// interrupted deletion left of them is still readable, so it is reported too.
    pub fn readable_copy(&self) -> Result<Option<(PathBuf, u64)>, TrialError> {
        let Form::Encrypted { folder_id } = self.form()? else {
            return Ok(None);
        };
        let left = self.discarded_dir(&folder_id).join(DISCARDED_READABLE);
        for dir in [self.readable_dir(&folder_id), left] {
            if disk::exists(&dir)? {
                if !disk::is_dir(&dir)? {
                    return Err(TrialError::NotTestData);
                }
                let size = size_of(&dir, &disk::tree(&dir, &FOLDERS)?.files)?;
                return Ok(Some((dir, size)));
            }
        }
        Ok(None)
    }

    fn checked_trial(
        &self,
        store: &impl SecretStore,
    ) -> Result<(String, Option<PathBuf>), TrialError> {
        let Form::Encrypted { folder_id } = self.form()? else {
            return Err(TrialError::NotEncrypted);
        };
        let aside = self.readable_dir(&folder_id);
        let aside = disk::is_dir(&aside)?.then_some(aside);
        let folder = EncryptedFolder::open(self, store)?;
        folder.check_contents(aside.as_deref())?;
        self.check_root_entries(&folder_id)?;
        // The name alone does not say that this is what an earlier deletion had checked.
        if let Some(left) = self.only_discarded(&folder_id, DISCARDED_READABLE)? {
            folder.check_discarded(&left)?;
        }
        Ok((folder_id, aside))
    }

    fn copies_there(&self, folder_id: &str) -> Result<Vec<String>, TrialError> {
        let mut names = Vec::new();
        for prefix in [ENCRYPTED_PREFIX, PLAIN_PREFIX, DISCARDED_PREFIX] {
            let name = format!("{prefix}{folder_id}");
            if disk::is_dir(&self.dir.join(&name))? {
                names.push(name);
            }
        }
        Ok(names)
    }

    fn check_root_entries(&self, folder_id: &str) -> Result<(), TrialError> {
        if fs::read(self.dir.join(MARKER_FILE))? != MARKER.as_bytes() {
            return Err(TrialError::NotTestData);
        }
        let mut allowed = vec![
            MARKER_FILE.to_owned(),
            TRIAL_LOCK_FILE.to_owned(),
            STATE_FILE.to_owned(),
        ];
        let lock = self.dir.join(WRITERS_LOCK_FILE);
        if disk::exists(&lock)? {
            disk::require_entries(&lock, &[])?;
            allowed.push(WRITERS_LOCK_FILE.to_owned());
        }
        allowed.extend(self.copies_there(folder_id)?);
        for name in FOLDERS {
            if fs::read(self.dir.join(name))? != MOVED_AWAY.as_bytes() {
                return Err(TrialError::NotTestData);
            }
            allowed.push(name.to_owned());
        }
        disk::require_entries(&self.dir, &allowed)?;
        if fs::metadata(self.dir.join(TRIAL_LOCK_FILE))?.len() != 0 {
            return Err(TrialError::NotTestData);
        }
        Ok(())
    }

    pub fn delete_readable_copy(&self, store: &impl SecretStore) -> Result<(), TrialError> {
        let (id, aside) = self.checked_trial(store)?;
        self.clear_discarded(&id)?;
        if let Some(dir) = aside {
            self.discard(&id, &dir, DISCARDED_READABLE)?;
            self.clear_discarded(&id)?;
        }
        Ok(())
    }

    /// `name` in the folder for data on its way out, if it is there. Nothing else may be.
    fn only_discarded(&self, id: &str, name: &str) -> Result<Option<PathBuf>, TrialError> {
        let discarded = self.discarded_dir(id);
        if !disk::is_dir(&discarded)? {
            return Ok(None);
        }
        let there = disk::is_dir(&discarded.join(name))?.then(|| name.to_owned());
        disk::require_entries(&discarded, there.as_slice())?;
        Ok(there.map(|name| discarded.join(name)))
    }

    fn discard(&self, id: &str, dir: &Path, name: &str) -> Result<(), TrialError> {
        let discarded = self.discarded_dir(id);
        fs::create_dir_all(&discarded)?;
        fs::rename(dir, discarded.join(name))?;
        disk::sync_dir(&discarded)?;
        Ok(disk::sync_dir(&self.dir)?)
    }

    fn clear_discarded(&self, id: &str) -> Result<(), TrialError> {
        let discarded = self.discarded_dir(id);
        for name in [DISCARDED_READABLE, DISCARDED_ENCRYPTED] {
            if disk::is_dir(&discarded.join(name))? {
                fs::remove_dir_all(discarded.join(name))?;
            }
        }
        if disk::is_dir(&discarded)? {
            fs::remove_dir(discarded)?;
        }
        Ok(())
    }

    /// The trial whose copies an earlier [`TrialRoot::remove`] had checked and discarded before it
    /// failed, for example because the key store did not answer.
    fn removal_under_way(&self) -> Result<Option<String>, TrialError> {
        let Form::Encrypted { folder_id } = self.form()? else {
            return Ok(None);
        };
        // Only a removal takes `writers.lock` away, and before it the encrypted copy.
        let under_way = disk::is_dir(&self.discarded_dir(&folder_id))?
            || !disk::exists(&self.dir.join(WRITERS_LOCK_FILE))?;
        if disk::exists(&self.encrypted_dir(&folder_id))? || !under_way {
            return Ok(None);
        }
        if let Some(left) = self.only_discarded(&folder_id, DISCARDED_ENCRYPTED)? {
            crate::staged::own_files(&left)?;
        }
        // The readable copy was discarded first, so one that is here now was never checked.
        if disk::exists(&self.readable_dir(&folder_id))? {
            return Err(TrialError::NotTestData);
        }
        self.check_root_entries(&folder_id)?;
        Ok(Some(folder_id))
    }

    fn check_and_discard(&self, store: &impl SecretStore) -> Result<String, TrialError> {
        let (id, aside) = self.checked_trial(store)?;
        self.clear_discarded(&id)?;
        if let Some(dir) = aside {
            self.discard(&id, &dir, DISCARDED_READABLE)?;
            // As long as the index can still say what belongs to it.
            self.clear_discarded(&id)?;
        }
        self.discard(&id, &self.encrypted_dir(&id), DISCARDED_ENCRYPTED)?;
        Ok(id)
    }

    pub fn forget_key(&self, store: &impl SecretStore) -> Result<(), TrialError> {
        let (id, _) = self.checked_trial(store)?;
        FileKey::forget(store, &id)
    }

    /// Hold the root lock until only the lock file and the empty directory remain. When it fails, it can
    /// be called again after the next [`TrialRoot::open`]: every step leaves what the next one needs to
    /// know that a removal was under way.
    pub fn remove(self, store: &impl SecretStore) -> Result<(), TrialError> {
        if !self.only_marker_left() {
            let id = match self.removal_under_way()? {
                Some(id) => id,
                None => self.check_and_discard(store)?,
            };
            FileKey::forget(store, &id)?;
            let lock = self.dir.join(WRITERS_LOCK_FILE);
            if disk::exists(&lock)? {
                fs::remove_dir(lock)?;
                disk::sync_dir(&self.dir)?;
            }
            self.clear_discarded(&id)?;
            for name in FOLDERS.into_iter().chain([STATE_FILE]) {
                fs::remove_file(self.dir.join(name))?;
            }
        }
        drop(self._lock);
        fs::remove_file(self.dir.join(TRIAL_LOCK_FILE))?;
        fs::remove_file(self.dir.join(MARKER_FILE))?;
        Ok(fs::remove_dir(self.dir)?)
    }

    /// What a removal takes away last.
    fn only_marker_left(&self) -> bool {
        let last = [MARKER_FILE, TRIAL_LOCK_FILE].map(str::to_owned);
        disk::require_entries(&self.dir, &last).is_ok()
    }

    pub(crate) fn encrypted_dir(&self, folder_id: &str) -> PathBuf {
        self.dir.join(format!("{ENCRYPTED_PREFIX}{folder_id}"))
    }

    /// The encrypted folder before anything in it is read or written. Through a link in its place the
    /// files would lie outside the folder this process holds alone.
    pub(crate) fn own_encrypted_dir(&self, folder_id: &str) -> Result<PathBuf, TrialError> {
        let dir = self.encrypted_dir(folder_id);
        if disk::exists(&dir)? && !disk::is_dir(&dir)? {
            return Err(TrialError::NotTestData);
        }
        Ok(dir)
    }

    fn readable_dir(&self, folder_id: &str) -> PathBuf {
        self.dir.join(format!("{PLAIN_PREFIX}{folder_id}"))
    }

    fn discarded_dir(&self, folder_id: &str) -> PathBuf {
        self.dir.join(format!("{DISCARDED_PREFIX}{folder_id}"))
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
        self.check_lock_can_move()?;
        let lock = self.dir.join(WRITERS_LOCK_FILE);
        fs::rename(&lock, self.lock_before())?;
        fs::create_dir(&lock)?;
        Ok(disk::sync_dir(&self.dir)?)
    }

    fn lock_before(&self) -> PathBuf {
        self.dir.join("writers.lock-before")
    }

    /// Nothing may lie where the old lock file goes, and the lock file itself holds nothing.
    fn check_lock_can_move(&self) -> Result<(), TrialError> {
        let content = fs::metadata(self.dir.join(WRITERS_LOCK_FILE))?.len();
        if content != 0 || disk::exists(&self.lock_before())? {
            return Err(TrialError::NotTestData);
        }
        Ok(())
    }

    /// The old lock file was empty when it moved. Anything else under its name is not ours to drop.
    fn check_lock_before(&self) -> Result<(), TrialError> {
        let path = self.lock_before();
        let ours =
            !disk::exists(&path)? || (disk::is_file(&path)? && fs::metadata(&path)?.len() == 0);
        ours.then_some(()).ok_or(TrialError::NotTestData)
    }

    pub(crate) fn stage_switch(&self, folder_id: &str) -> Result<(), TrialError> {
        let text = state_text(folder_id)?;
        if disk::exists(&self.encrypted_dir(folder_id))? {
            return Err(TrialError::NotTestData);
        }
        self.check_lock_can_move()?;
        Ok(disk::create(
            &self.dir.join(STATE_FILE).with_extension("part"),
            &text,
        )?)
    }

    /// The only moment that counts: before it the readable folders are the data, after it the copy.
    pub(crate) fn switch(&self, id: &str) -> Result<(), TrialError> {
        let state = self.dir.join(STATE_FILE);
        if disk::exists(&state)? || Self::state_id(&fs::read(state.with_extension("part"))?)? != id
        {
            return Err(TrialError::NotTestData);
        }
        Ok(disk::promote(&self.dir.join(STATE_FILE))?)
    }

    /// Moves the readable folders aside and leaves a file in the place of each, so that versions
    /// before 1.29.7, which know no `writers.lock`, can neither find nor make projects there.
    pub(crate) fn finish(&self, folder_id: &str) -> Result<(), TrialError> {
        self.check_lock_before()?;
        for folder in FOLDERS {
            self.move_aside(folder_id, folder)?;
        }
        Ok(remove_if_there(&self.lock_before())?)
    }

    pub(crate) fn move_aside(&self, folder_id: &str, folder: &str) -> Result<(), TrialError> {
        let here = self.dir.join(folder);
        let aside = self.readable_dir(folder_id);
        if disk::is_dir(&here)? {
            if !disk::exists(&aside)? {
                fs::create_dir(&aside)?;
            }
            if !disk::is_dir(&aside)? {
                // Through a link the folder would end up outside the trial.
                return Err(TrialError::NotTestData);
            }
            let target = aside.join(folder);
            if disk::exists(&target)? {
                // Something made the folder anew. Neither of the two is ours to drop.
                return Err(TrialError::ChangedMeanwhile(folder.to_owned()));
            }
            fs::rename(&here, &target)?;
            disk::sync_dir(&aside)?;
        }
        Self::leave_placeholder(&here)
    }

    /// Our own file in the place of a folder, written again when an earlier one was cut off.
    fn leave_placeholder(here: &Path) -> Result<(), TrialError> {
        if disk::is_file(here)? {
            let text = fs::read(here)?;
            if text == MOVED_AWAY.as_bytes() {
                return Ok(());
            }
            if !MOVED_AWAY.as_bytes().starts_with(&text) {
                return Err(TrialError::NotTestData);
            }
            fs::remove_file(here)?;
        }
        // Refuses whatever else lies there, a link too.
        Ok(disk::create(here, MOVED_AWAY.as_bytes())?)
    }

    /// Before the switch only the unfinished copy, its key and the shut-out are ours to remove.
    /// The staged state names the key, so it stays until the key is gone.
    pub(crate) fn remove_unfinished(&self, store: &impl SecretStore) -> Result<(), TrialError> {
        let staged = self.dir.join(STATE_FILE).with_extension("part");
        let pending = Self::staged_id(&staged)?;
        self.check_unfinished(pending.as_deref())?;
        let Some(id) = pending else {
            // At most the beginning of the staged state is there, and nothing was built on it yet.
            return Ok(remove_if_there(&staged)?);
        };
        self.check_lock_before()?;
        let dir = self.encrypted_dir(&id);
        if disk::exists(&dir)? {
            crate::staged::remove_incomplete(&dir)?;
        }
        let lock = self.dir.join(WRITERS_LOCK_FILE);
        if disk::is_dir(&lock)? {
            fs::remove_dir(&lock)?;
        }
        remove_if_there(&self.lock_before())?;
        FileKey::forget(store, &id)?;
        Ok(remove_if_there(&staged)?)
    }

    /// The folder an unfinished conversion was writing. A state cut off while it was written names none.
    fn staged_id(staged: &Path) -> Result<Option<String>, TrialError> {
        if !disk::exists(staged)? {
            return Ok(None);
        }
        let text = fs::read(staged)?;
        match Self::state_id(&text) {
            Ok(id) => Ok(Some(id)),
            Err(TrialError::Damaged(_)) if is_cut_off_state(&text)? => Ok(None),
            Err(error) => Err(error),
        }
    }

    fn check_unfinished(&self, pending: Option<&str>) -> Result<(), TrialError> {
        for folder in FOLDERS {
            // A folder that was moved aside means the switch happened and its file got lost. The
            // encrypted copy may then be the only one, so nothing is removed.
            if !disk::is_dir(&self.dir.join(folder))? {
                return Err(TrialError::Damaged(STATE_FILE.to_owned()));
            }
        }
        self.check_no_other_copy(pending)
    }

    /// A promoted state consumes the staged name. Without that proof a missing state is ambiguous.
    fn check_no_other_copy(&self, pending: Option<&str>) -> Result<(), TrialError> {
        for entry in fs::read_dir(&self.dir)? {
            let entry = entry?;
            let name = entry.file_name();
            let name = name.to_str().ok_or(TrialError::NotTestData)?;
            let other_copy = name
                .strip_prefix(ENCRYPTED_PREFIX)
                .is_some_and(|id| Some(id) != pending);
            if other_copy || name.starts_with(PLAIN_PREFIX) {
                return Err(TrialError::Damaged(STATE_FILE.to_owned()));
            }
        }
        Ok(())
    }
}

fn state_text(folder_id: &str) -> Result<Vec<u8>, TrialError> {
    let state = State {
        format: STATE_FORMAT,
        folder_id: folder_id.to_owned(),
    };
    Ok(serde_json::to_vec(&state).map_err(io::Error::from)?)
}

/// The beginning of a state this version writes. Anything else that cannot be read is not ours.
fn is_cut_off_state(text: &[u8]) -> Result<bool, TrialError> {
    let start = state_text("")?.len() - "\"}".len();
    let id = text.iter().skip(start).copied().chain(b"0".repeat(32));
    let id = String::from_utf8_lossy(&id.take(32).collect::<Vec<_>>()).into_owned();
    let whole = state_text(&id)?;
    Ok(InstallationScopeId::parse(&id).is_ok()
        && text.len() < whole.len()
        && whole.starts_with(text))
}

fn is_test_project(name: &str) -> bool {
    name.strip_prefix(TEST_PROJECT_PREFIX)
        .is_some_and(|rest| !rest.is_empty() && rest.bytes().all(|b| b.is_ascii_alphanumeric()))
}

pub(crate) fn size_of(dir: &Path, files: &[String]) -> Result<u64, TrialError> {
    files.iter().try_fold(0u64, |sum, path| {
        Ok(sum.saturating_add(fs::metadata(dir.join(path))?.len()))
    })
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

//! The encrypted copy: one `WSR1` envelope per file under a number, and an encrypted list that says
//! which number is which file. Names, like contents, are unreadable without the key; the number and
//! the size of the files are not hidden.

use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use worldscript_secure_storage::secure_store::SecretStore;
use worldscript_secure_storage::{
    open, parse_envelope, seal, Key, RecordClass, RecordContext, RecordMeta, SealTarget,
};

use crate::disk;
use crate::error::TrialError;
use crate::keys::{Confirmed, FileKey, KeyPackage, RecoveryKey, FIRST};
use crate::root::{Form, TrialRoot, FOLDERS};

const INDEX_FILE: &str = "index.wsr";
const RECOVERY_FILE: &str = "recovery.wsrp";
const WRAPPED_KEY_FILE: &str = "file-key.wsr";
const INDEX_ID: &str = "reduced/v1/index";

#[derive(Default, Serialize, Deserialize)]
struct Index {
    next: u64,
    files: BTreeMap<String, u64>,
}

/// An encrypted folder whose key is at hand.
pub struct EncryptedFolder {
    dir: PathBuf,
    folder_id: String,
    key: Key,
    index: Index,
}

/// One encrypted file: its name on disk, and what the encryption binds it to.
struct Record<'a> {
    name: String,
    class: RecordClass,
    id: &'a str,
}

impl Record<'static> {
    fn index() -> Self {
        Record {
            name: INDEX_FILE.to_owned(),
            class: RecordClass::ProjectMetadata,
            id: INDEX_ID,
        }
    }
}

impl<'a> Record<'a> {
    fn file(number: u64, class: RecordClass, path: &'a str) -> Self {
        Record {
            name: format!("{number}.wsr"),
            class,
            id: path,
        }
    }
}

/// Which kind of record a file is; a path outside the three folders is none.
fn class_of(path: &str) -> Option<RecordClass> {
    const CLASSES: [RecordClass; 3] = [
        RecordClass::Project,
        RecordClass::Snapshot,
        RecordClass::Image,
    ];
    let (folder, rest) = path.split_once('/')?;
    let plain = |part: &str| !part.is_empty() && part != "." && part != "..";
    if !rest.split('/').all(plain) || rest.contains('\\') {
        return None;
    }
    let at = FOLDERS.iter().position(|known| *known == folder)?;
    Some(CLASSES[at])
}

fn damaged(what: &str) -> TrialError {
    TrialError::Damaged(what.to_owned())
}

impl EncryptedFolder {
    /// Opens the folder that counts, with the key from the key store.
    pub fn open(root: &TrialRoot, store: &impl SecretStore) -> Result<Self, TrialError> {
        let folder_id = current(root)?;
        let key = FileKey::load(store, &folder_id)?;
        Self::with_key(root, folder_id, &key)
    }

    /// Opens the folder with the recovery key and puts the file key into the key store again: for an
    /// empty key store or a new computer.
    pub fn restore(
        root: &TrialRoot,
        store: &impl SecretStore,
        typed: &str,
    ) -> Result<Self, TrialError> {
        let folder_id = current(root)?;
        let recovery_key = RecoveryKey::parse(typed)?;
        let key = read_package(&root.encrypted_dir(&folder_id))?.open(&recovery_key, &folder_id)?;
        let folder = Self::with_key(root, folder_id, &key)?;
        key.save(store, &folder.folder_id)?;
        Ok(folder)
    }

    fn with_key(root: &TrialRoot, folder_id: String, key: &FileKey) -> Result<Self, TrialError> {
        let mut folder = EncryptedFolder {
            dir: root.encrypted_dir(&folder_id),
            folder_id,
            key: key.cipher_key(),
            index: Index::default(),
        };
        let list = folder.unseal(&Record::index())?;
        folder.index = serde_json::from_slice(&list).map_err(|_| damaged(INDEX_FILE))?;
        Ok(folder)
    }

    /// Starts an empty folder and lays the copy of the key next to it.
    pub(crate) fn start(root: &TrialRoot, keys: &Confirmed) -> Result<Self, TrialError> {
        let dir = root.encrypted_dir(&keys.folder_id);
        fs::create_dir(&dir)?;
        disk::sync_parent(&dir)?;
        disk::create(&dir.join(RECOVERY_FILE), &keys.package.recovery)?;
        disk::create(&dir.join(WRAPPED_KEY_FILE), &keys.package.wrapped_key)?;
        Ok(EncryptedFolder {
            dir,
            folder_id: keys.folder_id.clone(),
            key: keys.file_key.cipher_key(),
            index: Index::default(),
        })
    }

    /// Opens the copy from disk with nothing but the recovery key, whether or not it counts yet.
    pub(crate) fn reopen(root: &TrialRoot, keys: &Confirmed) -> Result<Self, TrialError> {
        let dir = root.encrypted_dir(&keys.folder_id);
        let key = read_package(&dir)?.open(&keys.recovery_key, &keys.folder_id)?;
        Self::with_key(root, keys.folder_id.clone(), &key)
    }

    /// The files, as `projects/…`, `snapshots/…` and `images/…`.
    pub fn files(&self) -> impl Iterator<Item = &str> {
        self.index.files.keys().map(String::as_str)
    }

    pub fn read(&self, path: &str) -> Result<Vec<u8>, TrialError> {
        let missing = || io::Error::from(io::ErrorKind::NotFound);
        let number = self.index.files.get(path).ok_or_else(missing)?;
        let class = class_of(path).ok_or_else(|| damaged(path))?;
        self.unseal(&Record::file(*number, class, path))
    }

    /// Saves one file. Afterwards either the old or the new content is there, never a part of it.
    pub fn write(&mut self, path: &str, content: &[u8]) -> Result<(), TrialError> {
        let is_new = self.write_content(path, content)?;
        // The list comes last: a new file the process did not get to list was never saved.
        if is_new {
            self.write_index()?;
        }
        Ok(())
    }

    /// Writes the content and says whether the list has to be written too.
    pub(crate) fn write_content(&mut self, path: &str, content: &[u8]) -> Result<bool, TrialError> {
        let class = class_of(path).ok_or_else(|| TrialError::NotARegularFile(path.to_owned()))?;
        if let Some(number) = self.index.files.get(path) {
            self.seal(&Record::file(*number, class, path), content)?;
            return Ok(false);
        }
        let number = self.index.next;
        self.seal(&Record::file(number, class, path), content)?;
        self.index.next += 1;
        self.index.files.insert(path.to_owned(), number);
        Ok(true)
    }

    pub(crate) fn write_index(&self) -> Result<(), TrialError> {
        let list = serde_json::to_vec(&self.index).map_err(io::Error::from)?;
        self.seal(&Record::index(), &list)
    }

    fn context<'a>(&'a self, record: &Record<'a>) -> RecordContext<'a> {
        RecordContext {
            record_class: record.class,
            logical_record_id: record.id,
            project_id: Some(&self.folder_id),
        }
    }

    fn seal(&self, record: &Record<'_>, content: &[u8]) -> Result<(), TrialError> {
        let path = self.dir.join(&record.name);
        let target = SealTarget {
            context: self.context(record),
            meta: RecordMeta {
                record_generation: next_generation(&path)?,
                ..FIRST
            },
        };
        let sealed = seal(&self.key, &target, content)
            .map_err(|error| TrialError::Io(io::Error::other(format!("{error:?}"))))?;
        Ok(disk::replace(&path, &sealed)?)
    }

    fn unseal(&self, record: &Record<'_>) -> Result<Vec<u8>, TrialError> {
        let bytes = read_own(&self.dir.join(&record.name))?;
        let envelope = parse_envelope(&bytes).map_err(|_| damaged(record.id))?;
        open(&self.key, &self.context(record), &envelope).map_err(|_| damaged(record.id))
    }
}

fn current(root: &TrialRoot) -> Result<String, TrialError> {
    match root.form()? {
        Form::Encrypted { folder_id } => Ok(folder_id),
        Form::Readable => Err(TrialError::NotEncrypted),
    }
}

/// A file of the encrypted folder; that it is missing is damage, not an empty answer.
fn read_own(path: &Path) -> Result<Vec<u8>, TrialError> {
    fs::read(path).map_err(|error| match error.kind() {
        io::ErrorKind::NotFound => damaged(&path.file_name().unwrap_or_default().to_string_lossy()),
        _ => TrialError::Io(error),
    })
}

fn read_package(dir: &Path) -> Result<KeyPackage, TrialError> {
    Ok(KeyPackage {
        recovery: read_own(&dir.join(RECOVERY_FILE))?,
        wrapped_key: read_own(&dir.join(WRAPPED_KEY_FILE))?,
    })
}

/// One more than the version on disk, `1` for a new file.
fn next_generation(path: &Path) -> Result<u64, TrialError> {
    if !disk::exists(path)? {
        return Ok(1);
    }
    let bytes = read_own(path)?;
    let envelope = parse_envelope(&bytes).map_err(|_| damaged(&path.to_string_lossy()))?;
    Ok(envelope.header().record_generation.saturating_add(1))
}

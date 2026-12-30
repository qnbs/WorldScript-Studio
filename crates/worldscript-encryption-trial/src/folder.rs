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

#[derive(Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Index {
    next: u64,
    files: BTreeMap<String, u64>,
    records: BTreeMap<u64, String>,
    original_end: u64,
    recovery: Vec<u8>,
    wrapped_key: Vec<u8>,
}

/// An encrypted folder whose key is at hand.
pub struct EncryptedFolder {
    _writer: std::rc::Rc<fs::File>,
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
            _writer: root.writer()?,
            key: key.cipher_key(),
            index: Index::default(),
        };
        folder.index = folder.read_index()?;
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
            _writer: root.writer()?,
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
        self.unseal(&Record::file(*number, class, path), Some(*number))
    }

    fn read_index(&self) -> Result<Index, TrialError> {
        let list = self.unseal(&Record::index(), None)?;
        let index: Index = serde_json::from_slice(&list).map_err(|_| damaged(INDEX_FILE))?;
        let invalid = |(n, p): (&u64, &String)| *n >= index.next || class_of(p).is_none();
        if index.original_end > index.next || index.records.iter().any(invalid) {
            return Err(damaged(INDEX_FILE));
        }
        let mut seen = std::collections::BTreeSet::new();
        for (path, number) in &index.files {
            if index.records.get(number) != Some(path) || !seen.insert(number) {
                return Err(damaged(INDEX_FILE));
            }
        }
        Ok(index)
    }

    /// The index is the commit point. Never replace a file the on-disk index still references.
    pub fn write(&mut self, path: &str, content: &[u8]) -> Result<(), TrialError> {
        if self.read_index()? != self.index {
            return Err(TrialError::ChangedMeanwhile(INDEX_FILE.to_owned()));
        }
        if self.index.files.contains_key(path) {
            self.read(path)?;
        }
        let previous = self.index.clone();
        self.write_content(path, content)?;
        if let Err(error) = self.write_index() {
            self.index = previous;
            return Err(error);
        }
        Ok(())
    }

    pub(crate) fn write_content(&mut self, path: &str, content: &[u8]) -> Result<(), TrialError> {
        let class = class_of(path).ok_or_else(|| TrialError::NotARegularFile(path.to_owned()))?;
        let mut number = self.index.next;
        // An interrupted save can leave an uncommitted record. Never reuse or overwrite it.
        while disk::exists(&self.dir.join(format!("{number}.wsr")))? {
            number = number.checked_add(1).ok_or_else(|| damaged(INDEX_FILE))?;
        }
        let generation = number.checked_add(1).ok_or_else(|| damaged(INDEX_FILE))?;
        let record = Record::file(number, class, path);
        let sealed = self.seal(&record, content, generation)?;
        disk::create(&self.dir.join(record.name), &sealed)?;
        self.index.next = generation;
        self.index.files.insert(path.to_owned(), number);
        self.index.records.insert(number, path.to_owned());
        Ok(())
    }

    pub(crate) fn commit_original(&mut self) -> Result<(), TrialError> {
        let package = read_package(&self.dir)?;
        self.index.recovery = package.recovery;
        self.index.wrapped_key = package.wrapped_key;
        self.index.original_end = self.index.next;
        self.write_index()
    }

    /// The encrypted index records the original files as well as later saves. Unknown files stay put.
    pub(crate) fn check_contents(&self, readable: Option<&Path>) -> Result<(), TrialError> {
        let package = read_package(&self.dir)?;
        if self.index.recovery != package.recovery || self.index.wrapped_key != package.wrapped_key
        {
            return Err(TrialError::NotTestData);
        }
        let mut sealed = [INDEX_FILE, RECOVERY_FILE, WRAPPED_KEY_FILE]
            .map(String::from)
            .to_vec();
        let originals = self.index.records.range(..self.index.original_end);
        if let Some(dir) = readable {
            let mut plain = FOLDERS.map(String::from).to_vec();
            plain.extend(originals.map(|(_, path)| path.clone()));
            disk::require_layout(dir, &plain)?;
        }
        for (&number, path) in &self.index.records {
            let record = Record::file(number, class_of(path).ok_or(TrialError::NotTestData)?, path);
            let bytes = self.unseal(&record, Some(number))?;
            sealed.push(record.name);
            if let Some(dir) = readable.filter(|_| number < self.index.original_end) {
                if fs::read(dir.join(path))? != bytes {
                    return Err(TrialError::NotTestData);
                }
            }
        }
        disk::require_layout(&self.dir, &sealed)
    }

    fn write_index(&self) -> Result<(), TrialError> {
        let list = serde_json::to_vec(&self.index).map_err(io::Error::from)?;
        let path = self.dir.join(INDEX_FILE);
        let sealed = self.seal(&Record::index(), &list, next_generation(&path)?)?;
        Ok(disk::replace(&path, &sealed)?)
    }

    fn context<'a>(&'a self, record: &Record<'a>) -> RecordContext<'a> {
        RecordContext {
            record_class: record.class,
            logical_record_id: record.id,
            project_id: Some(&self.folder_id),
        }
    }

    fn seal(
        &self,
        record: &Record<'_>,
        content: &[u8],
        generation: u64,
    ) -> Result<Vec<u8>, TrialError> {
        let target = SealTarget {
            context: self.context(record),
            meta: RecordMeta {
                record_generation: generation,
                ..FIRST
            },
        };
        seal(&self.key, &target, content)
            .map_err(|error| TrialError::Io(io::Error::other(format!("{error:?}"))))
    }

    fn unseal(&self, record: &Record<'_>, number: Option<u64>) -> Result<Vec<u8>, TrialError> {
        let bytes = read_own(&self.dir.join(&record.name))?;
        let envelope = parse_envelope(&bytes).map_err(|_| damaged(record.id))?;
        crate::keys::check_schema(&envelope)?;
        if number.is_some_and(|n| n.checked_add(1) != Some(envelope.header().record_generation)) {
            return Err(damaged(record.id));
        }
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
    crate::keys::check_schema(&envelope)?;
    Ok(envelope.header().record_generation.saturating_add(1))
}

/// Only a staged conversion may have these files. Never recursively remove an unknown directory.
pub(crate) fn remove_incomplete(dir: &Path) -> Result<(), TrialError> {
    if !disk::is_dir(dir)? {
        return Err(TrialError::NotTestData);
    }
    let mut files = Vec::new();
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let name = entry.file_name();
        let name = name.to_str().ok_or(TrialError::NotTestData)?;
        if !entry.file_type()?.is_file() {
            return Err(TrialError::NotTestData);
        }
        check_staged_file(name, &fs::read(entry.path())?)?;
        files.push(entry.path());
    }
    for file in files {
        fs::remove_file(file)?;
    }
    Ok(fs::remove_dir(dir)?)
}

fn check_staged_file(name: &str, bytes: &[u8]) -> Result<(), TrialError> {
    if name == RECOVERY_FILE {
        return if bytes.starts_with(b"WSRP") {
            Ok(())
        } else {
            Err(TrialError::NotTestData)
        };
    }
    let numbered = name
        .strip_suffix(".wsr")
        .and_then(|n| n.parse::<u64>().ok());
    if !matches!(name, INDEX_FILE | WRAPPED_KEY_FILE | "index.part") && numbered.is_none() {
        return Err(TrialError::NotTestData);
    }
    let envelope = parse_envelope(bytes).map_err(|_| damaged(name))?;
    crate::keys::check_schema(&envelope)
}

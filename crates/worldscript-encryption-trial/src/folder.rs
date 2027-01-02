//! The encrypted copy: one `WSR1` envelope per file under a number, and an encrypted list that says
//! which number is which file. Names, like contents, are unreadable without the key; the number and
//! the size of the files are not hidden.

use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use worldscript_secure_storage::secure_store::SecretStore;
use worldscript_secure_storage::{parse_envelope, RecordClass};

use crate::disk::{self, Tree};
use crate::error::TrialError;
use crate::keys::{check_schema, Confirmed, FileKey, KeyPackage};
use crate::records::{class_of, Binding, TrialKey, FOLDERS};
use crate::root::{Form, TrialRoot};
use crate::staged::check_staged_file;

pub(crate) const INDEX_FILE: &str = "index.wsr";
/// Where a new index lies until it takes its place.
pub(crate) const STAGED_INDEX_FILE: &str = "index.part";
pub(crate) const RECOVERY_FILE: &str = "recovery.wsrp";
pub(crate) const WRAPPED_KEY_FILE: &str = "file-key.wsr";
const INDEX_ID: &str = "reduced/v1/index";

#[derive(Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Index {
    next: u64,
    files: BTreeMap<String, u64>,
    records: BTreeMap<u64, String>,
    original_end: u64,
    /// Every directory of the original, because an empty one has no file that names it.
    original_directories: Vec<String>,
    recovery: Vec<u8>,
    wrapped_key: Vec<u8>,
}

impl Index {
    fn is_sound(&self) -> bool {
        let known = |path: &String| class_of(path).is_some();
        let directory = |path: &String| FOLDERS.contains(&path.as_str()) || known(path);
        let mut records = self.records.iter();
        self.original_end <= self.next
            && records.all(|(number, path)| *number < self.next && known(path))
            && self.original_directories.iter().all(directory)
            && self.names_each_record_once()
    }

    fn names_each_record_once(&self) -> bool {
        let mut seen = std::collections::BTreeSet::new();
        let mut files = self.files.iter();
        files.all(|(path, number)| self.records.get(number) == Some(path) && seen.insert(number))
    }
}

/// An encrypted folder whose key is at hand.
pub struct EncryptedFolder {
    _writer: std::rc::Rc<fs::File>,
    dir: PathBuf,
    key: TrialKey,
    index: Index,
}

/// One encrypted file: its name on disk, and what the encryption binds it to.
struct Record<'a> {
    name: String,
    binding: Binding<'a>,
}

impl Record<'static> {
    fn index() -> Self {
        Record {
            name: INDEX_FILE.to_owned(),
            binding: Binding {
                class: RecordClass::ProjectMetadata,
                id: INDEX_ID,
            },
        }
    }
}

impl<'a> Record<'a> {
    /// `None` for a path outside the three folders.
    fn file(number: u64, path: &'a str) -> Option<Self> {
        Some(Record {
            name: format!("{number}.wsr"),
            binding: Binding::of_file(path)?,
        })
    }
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
        let keys =
            read_package(&root.own_encrypted_dir(&folder_id)?)?.recover(&folder_id, typed)?;
        let folder = Self::with_key(root, folder_id, &keys.file_key)?;
        keys.save(store)?;
        Ok(folder)
    }

    fn with_key(root: &TrialRoot, folder_id: String, key: &FileKey) -> Result<Self, TrialError> {
        let mut folder = EncryptedFolder {
            dir: root.own_encrypted_dir(&folder_id)?,
            _writer: root.writer()?,
            key: TrialKey::new(folder_id, key.cipher_key()),
            index: Index::default(),
        };
        folder.index = folder.read_index()?;
        folder.clear_staged_index()?;
        Ok(folder)
    }

    /// Starts an empty folder and lays the copy of the key next to it.
    pub(crate) fn start(root: &TrialRoot, keys: &Confirmed) -> Result<Self, TrialError> {
        let dir = root.encrypted_dir(&keys.folder_id);
        fs::create_dir(&dir)?;
        disk::sync_parent(&dir)?;
        disk::create(&dir.join(RECOVERY_FILE), &keys.package().recovery)?;
        disk::create(&dir.join(WRAPPED_KEY_FILE), &keys.package().wrapped_key)?;
        Ok(EncryptedFolder {
            dir,
            _writer: root.writer()?,
            key: keys.key(),
            index: Index::default(),
        })
    }

    /// Opens the copy from disk with nothing but the recovery key, whether or not it counts yet.
    pub(crate) fn reopen(root: &TrialRoot, keys: &Confirmed) -> Result<Self, TrialError> {
        let dir = root.own_encrypted_dir(&keys.folder_id)?;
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
        let record = Record::file(*number, path).ok_or_else(|| damaged(path))?;
        self.unseal(&record, Some(*number))
    }

    fn read_index(&self) -> Result<Index, TrialError> {
        let list = self.unseal(&Record::index(), None)?;
        let index: Index = serde_json::from_slice(&list).map_err(|_| damaged(INDEX_FILE))?;
        if !index.is_sound() {
            return Err(damaged(INDEX_FILE));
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
        self.publish(previous)
    }

    /// Writes the index. After an error the handle goes on with the one that counts on disk: the new
    /// index may have taken its place although making that durable failed.
    fn publish(&mut self, previous: Index) -> Result<(), TrialError> {
        let result = self.write_index();
        self.settle(previous, &result);
        result
    }

    fn settle(&mut self, previous: Index, result: &Result<(), TrialError>) {
        if result.is_err() && !self.read_index().is_ok_and(|on_disk| on_disk == self.index) {
            self.index = previous;
        }
    }

    pub(crate) fn write_content(&mut self, path: &str, content: &[u8]) -> Result<(), TrialError> {
        let mut number = self.index.next;
        // An interrupted save can leave an uncommitted record. Never reuse or overwrite it.
        while disk::exists(&self.dir.join(format!("{number}.wsr")))? {
            number = number.checked_add(1).ok_or_else(|| damaged(INDEX_FILE))?;
        }
        let generation = number.checked_add(1).ok_or_else(|| damaged(INDEX_FILE))?;
        let record = Record::file(number, path)
            .ok_or_else(|| TrialError::NotARegularFile(path.to_owned()))?;
        let sealed = self.seal(&record, content, generation)?;
        disk::create(&self.dir.join(record.name), &sealed)?;
        self.index.next = generation;
        self.index.files.insert(path.to_owned(), number);
        self.index.records.insert(number, path.to_owned());
        Ok(())
    }

    pub(crate) fn commit_original(&mut self, directories: Vec<String>) -> Result<(), TrialError> {
        let package = read_package(&self.dir)?;
        self.index.recovery = package.recovery;
        self.index.wrapped_key = package.wrapped_key;
        self.index.original_end = self.index.next;
        self.index.original_directories = directories;
        self.write_index()
    }

    pub(crate) fn original_directories(&self) -> &[String] {
        &self.index.original_directories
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
        if let Some(dir) = readable {
            disk::require_layout(dir, &self.original())?;
            self.check_readable(dir)?;
        }
        for (&number, path) in &self.index.records {
            let record = Record::file(number, path).ok_or(TrialError::NotTestData)?;
            self.unseal(&record, Some(number))?;
            sealed.push(record.name);
        }
        sealed.extend(self.records_of_failed_saves()?);
        let files = sealed;
        let directories = Vec::new();
        disk::require_layout(&self.dir, &Tree { files, directories })
    }

    /// A save that failed or was cut off leaves its record without an entry in the index. Such records
    /// lie among the later ones or directly behind the last; a number further away is not from a save.
    fn records_of_failed_saves(&self) -> Result<Vec<String>, TrialError> {
        let mut found = Vec::new();
        for number in self.index.original_end.. {
            let name = format!("{number}.wsr");
            let path = self.dir.join(&name);
            if self.index.records.contains_key(&number) {
                continue;
            }
            if disk::is_file(&path)? {
                check_staged_file(&name, &fs::read(path)?)?;
                found.push(name);
            } else if number >= self.index.next {
                break;
            }
        }
        Ok(found)
    }

    fn original(&self) -> Tree {
        let files = self.index.records.range(..self.index.original_end);
        Tree {
            files: files.map(|(_, path)| path.clone()).collect(),
            directories: self.index.original_directories.clone(),
        }
    }

    /// What an interrupted deletion left of the readable copy: only files of the original, unchanged.
    pub(crate) fn check_discarded(&self, dir: &Path) -> Result<(), TrialError> {
        disk::require_rest_of(dir, &self.original())?;
        self.check_readable(dir)
    }

    fn check_readable(&self, dir: &Path) -> Result<(), TrialError> {
        for (&number, path) in self.index.records.range(..self.index.original_end) {
            let record = Record::file(number, path).ok_or(TrialError::NotTestData)?;
            let there = disk::exists(&dir.join(path))?;
            if there && fs::read(dir.join(path))? != self.unseal(&record, Some(number))? {
                return Err(TrialError::NotTestData);
            }
        }
        Ok(())
    }

    /// An index that never took its place does not count, and this handle is the only writer. It goes
    /// only when it is ours: begun by this version, or complete and readable with this key.
    fn clear_staged_index(&self) -> Result<(), TrialError> {
        let path = self.dir.join(STAGED_INDEX_FILE);
        if !disk::exists(&path)? {
            return Ok(());
        }
        if !disk::is_file(&path)? {
            return Err(TrialError::NotTestData);
        }
        let bytes = fs::read(&path)?;
        check_staged_file(STAGED_INDEX_FILE, &bytes)?;
        if parse_envelope(&bytes).is_ok() {
            self.key
                .open_as(Record::index().binding, None, &bytes)
                .map_err(|_| TrialError::NotTestData)?;
        }
        Ok(fs::remove_file(path)?)
    }

    fn write_index(&self) -> Result<(), TrialError> {
        self.clear_staged_index()?;
        let list = serde_json::to_vec(&self.index).map_err(io::Error::from)?;
        let path = self.dir.join(INDEX_FILE);
        let sealed = self.seal(&Record::index(), &list, next_generation(&path)?)?;
        Ok(disk::replace(&path, &sealed)?)
    }

    fn seal(
        &self,
        record: &Record<'_>,
        content: &[u8],
        generation: u64,
    ) -> Result<Vec<u8>, TrialError> {
        self.key.seal_as(record.binding, generation, content)
    }

    fn unseal(&self, record: &Record<'_>, number: Option<u64>) -> Result<Vec<u8>, TrialError> {
        let bytes = read_own(&self.dir.join(&record.name))?;
        // The number of a file is given once, so it also says which generation belongs under it.
        let generation = match number {
            Some(number) => Some(
                number
                    .checked_add(1)
                    .ok_or_else(|| damaged(record.binding.id))?,
            ),
            None => None,
        };
        self.key
            .open_as(record.binding, generation, &bytes)
            .map_err(|error| match error {
                TrialError::NewerFormat => error,
                _ => damaged(record.binding.id),
            })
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
    check_schema(&envelope)?;
    let next = envelope.header().record_generation.checked_add(1);
    next.ok_or_else(|| damaged(INDEX_FILE))
}

#[cfg(test)]
mod tests {
    use worldscript_secure_storage::secure_store::MemorySecretStore;

    use super::*;
    use crate::keys::Prepared;

    struct Tidy(std::path::PathBuf);

    impl Drop for Tidy {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn after_a_failed_save_the_handle_goes_on_with_the_index_on_disk() {
        let dir = std::env::temp_dir().join(format!("ws-trial-publish-{}", std::process::id()));
        let _tidy = Tidy(dir.clone());
        TrialRoot::create(&dir, "encryption-trial-1", "{}").expect("trial folder");
        let root = TrialRoot::open(&dir, &MemorySecretStore::new()).expect("open");
        let prepared = Prepared::new().expect("keys");
        let shown = prepared.recovery_key().in_groups();
        let keys = prepared.confirm(&shown).expect("right key");
        let mut folder = EncryptedFolder::start(&root, &keys).expect("start");
        folder.commit_original(Vec::new()).expect("index");
        let failed = Err(TrialError::Io(io::Error::from(io::ErrorKind::Other)));

        // The save failed before the new index took its place.
        let previous = folder.index.clone();
        folder
            .write_content("images/lost", b"lost")
            .expect("content");
        folder.settle(previous, &failed);
        assert_eq!(folder.files().count(), 0);

        // The new index took its place, and only making that durable failed.
        let previous = folder.index.clone();
        folder.write_content("images/one", b"one").expect("content");
        folder.write_index().expect("in its place");
        folder.settle(previous, &failed);
        folder.write("images/two", b"two").expect("goes on");
        let files: Vec<_> = folder.files().collect();
        assert_eq!(files, ["images/one", "images/two"]);
    }
}

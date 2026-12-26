//! The caller supplies the path and expected generation from the authenticated index.
use crate::keys::{check_schema, FileKey, FIRST};
use crate::TrialError;
use worldscript_secure_storage::secure_store::SecretStore;
use worldscript_secure_storage::{
    open, parse_envelope, seal, InstallationScopeId, Key, RecordClass, RecordContext, RecordMeta,
    SealTarget,
};

pub const FOLDERS: [&str; 3] = ["projects", "snapshots", "images"];

pub(crate) fn class_of(path: &str) -> Option<RecordClass> {
    let (folder, rest) = path.split_once('/')?;
    if rest.contains(['\\', ':', '\0']) || rest.split('/').any(|p| matches!(p, "" | "." | "..")) {
        return None;
    }
    let at = FOLDERS.iter().position(|known| *known == folder)?;
    Some(
        [
            RecordClass::Project,
            RecordClass::Snapshot,
            RecordClass::Image,
        ][at],
    )
}

/// A key bound to one trial. The raw bytes never cross this interface.
pub struct TrialKey {
    folder_id: String,
    key: Key,
}

impl TrialKey {
    pub(crate) fn new(folder_id: String, key: Key) -> Self {
        Self { folder_id, key }
    }

    pub fn load(store: &impl SecretStore, folder_id: &str) -> Result<Self, TrialError> {
        InstallationScopeId::parse(folder_id)?;
        let key = FileKey::load(store, folder_id)?;
        Ok(Self::new(folder_id.to_owned(), key.cipher_key()))
    }

    fn context<'a>(&'a self, path: &'a str) -> Result<RecordContext<'a>, TrialError> {
        Ok(RecordContext {
            record_class: class_of(path).ok_or(TrialError::InvalidRecord)?,
            logical_record_id: path,
            project_id: Some(&self.folder_id),
        })
    }

    pub fn seal(&self, path: &str, generation: u64, content: &[u8]) -> Result<Vec<u8>, TrialError> {
        let target = SealTarget {
            context: self.context(path)?,
            meta: RecordMeta {
                record_generation: generation,
                ..FIRST
            },
        };
        Ok(seal(&self.key, &target, content)?)
    }

    pub fn open(&self, path: &str, generation: u64, bytes: &[u8]) -> Result<Vec<u8>, TrialError> {
        let envelope = parse_envelope(bytes)?;
        check_schema(&envelope)?;
        if envelope.header().record_generation != generation {
            return Err(TrialError::Damaged("record generation".to_owned()));
        }
        Ok(open(&self.key, &self.context(path)?, &envelope)?)
    }
}

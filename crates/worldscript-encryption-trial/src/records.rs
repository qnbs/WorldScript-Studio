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

/// What the encryption binds a record to, beside its folder.
#[derive(Clone, Copy)]
pub(crate) struct Binding<'a> {
    pub(crate) class: RecordClass,
    pub(crate) id: &'a str,
}

impl<'a> Binding<'a> {
    pub(crate) fn of_file(path: &'a str) -> Option<Self> {
        class_of(path).map(|class| Binding { class, id: path })
    }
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

    pub fn seal(&self, path: &str, generation: u64, content: &[u8]) -> Result<Vec<u8>, TrialError> {
        let binding = Binding::of_file(path).ok_or(TrialError::InvalidRecord)?;
        self.seal_as(binding, generation, content)
    }

    pub fn open(&self, path: &str, generation: u64, bytes: &[u8]) -> Result<Vec<u8>, TrialError> {
        let binding = Binding::of_file(path).ok_or(TrialError::InvalidRecord)?;
        self.open_as(binding, Some(generation), bytes)
    }

    fn context<'a>(&'a self, binding: Binding<'a>) -> RecordContext<'a> {
        RecordContext {
            record_class: binding.class,
            logical_record_id: binding.id,
            project_id: Some(&self.folder_id),
        }
    }

    pub(crate) fn seal_as(
        &self,
        binding: Binding<'_>,
        generation: u64,
        content: &[u8],
    ) -> Result<Vec<u8>, TrialError> {
        let target = SealTarget {
            context: self.context(binding),
            meta: RecordMeta {
                record_generation: generation,
                ..FIRST
            },
        };
        Ok(seal(&self.key, &target, content)?)
    }

    /// Without a `generation` the caller has nothing to compare with: only the index is read so.
    pub(crate) fn open_as(
        &self,
        binding: Binding<'_>,
        generation: Option<u64>,
        bytes: &[u8],
    ) -> Result<Vec<u8>, TrialError> {
        let envelope = parse_envelope(bytes)?;
        check_schema(&envelope)?;
        if generation.is_some_and(|known| known != envelope.header().record_generation) {
            return Err(TrialError::Damaged("record generation".to_owned()));
        }
        Ok(open(&self.key, &self.context(binding), &envelope)?)
    }
}

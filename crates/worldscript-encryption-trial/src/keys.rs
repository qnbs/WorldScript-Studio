//! The two keys: a random one encrypts the files and lies in the key store; the recovery key is shown
//! once and opens a copy of the first one that lies next to the data.

use std::fmt;

use worldscript_secure_storage::secure_store::SecretStore;
use worldscript_secure_storage::{
    open, parse_envelope, seal, unwrap_recovery, wrap_recovery, InstallationScopeId, Key, OsRandom,
    RandomSource, RecordClass, RecordContext, RecordMeta, RecoveryMaterial, SealTarget,
};
use zeroize::Zeroizing;

use crate::error::TrialError;

const KEY_LEN: usize = 32;
/// No I, L, O or U, so nothing on paper can be mistaken for a digit or another letter.
const ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/// 32 characters of 5 bits are 160 bits.
const RECOVERY_KEY_LEN: usize = 32;
const GROUP: usize = 4;
const TEST_RECORD: &[u8] = b"worldscript recovery test";

fn random<const N: usize>() -> Result<Zeroizing<[u8; N]>, TrialError> {
    let mut bytes = Zeroizing::new([0u8; N]);
    OsRandom
        .fill(bytes.as_mut())
        .map_err(|_| TrialError::NoRandomness)?;
    Ok(bytes)
}

/// The key the writer keeps on paper. `Debug` never shows it.
pub struct RecoveryKey(Zeroizing<String>);

impl RecoveryKey {
    fn generate() -> Result<Self, TrialError> {
        let bytes = random::<RECOVERY_KEY_LEN>()?;
        let letters = bytes
            .iter()
            .map(|byte| char::from(ALPHABET[usize::from(byte & 31)]));
        Ok(RecoveryKey(Zeroizing::new(letters.collect())))
    }

    /// Reads what a person typed: small letters, spaces and dashes do not matter, and the letters
    /// that look like a digit count as that digit.
    pub fn parse(typed: &str) -> Result<Self, TrialError> {
        let mut key = Zeroizing::new(String::with_capacity(RECOVERY_KEY_LEN));
        for letter in typed.chars().filter(|c| !c.is_whitespace() && *c != '-') {
            let letter = match letter.to_ascii_uppercase() {
                'O' => '0',
                'I' | 'L' => '1',
                other => other,
            };
            let known = u8::try_from(letter).is_ok_and(|byte| ALPHABET.contains(&byte));
            if !known || key.len() == RECOVERY_KEY_LEN {
                return Err(TrialError::WrongRecoveryKey);
            }
            key.push(letter);
        }
        if key.len() == RECOVERY_KEY_LEN {
            Ok(RecoveryKey(key))
        } else {
            Err(TrialError::WrongRecoveryKey)
        }
    }

    /// The key in groups of four, to be shown once.
    pub fn in_groups(&self) -> Zeroizing<String> {
        let mut shown = Zeroizing::new(String::with_capacity(RECOVERY_KEY_LEN + 7));
        for (at, letter) in self.0.chars().enumerate() {
            if at > 0 && at % GROUP == 0 {
                shown.push('-');
            }
            shown.push(letter);
        }
        shown
    }
}

impl fmt::Debug for RecoveryKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("RecoveryKey(<hidden>)")
    }
}

/// The key that encrypts the files of one folder.
pub(crate) struct FileKey(Zeroizing<[u8; KEY_LEN]>);

impl FileKey {
    fn from_slice(bytes: &[u8]) -> Option<Self> {
        let mut key = Zeroizing::new([0u8; KEY_LEN]);
        if bytes.len() != KEY_LEN {
            return None;
        }
        key.copy_from_slice(bytes);
        Some(FileKey(key))
    }

    pub(crate) fn cipher_key(&self) -> Key {
        Key::from_bytes(&mut Zeroizing::new(*self.0))
    }

    fn account(folder_id: &str) -> String {
        format!("folder-{folder_id}")
    }

    /// The key of `folder_id` from the key store.
    pub(crate) fn load(store: &impl SecretStore, folder_id: &str) -> Result<Self, TrialError> {
        let stored = store.get(&Self::account(folder_id))?;
        let stored = stored.ok_or(TrialError::KeyMissing)?;
        Self::from_slice(&stored).ok_or(TrialError::KeyMissing)
    }

    /// Puts the key into the key store and reads it back: a store that forgets is noticed now.
    pub(crate) fn save(&self, store: &impl SecretStore, folder_id: &str) -> Result<(), TrialError> {
        let account = Self::account(folder_id);
        if store.get(&account)?.is_none() {
            store.set(&account, self.0.as_slice())?;
        }
        self.verify_store(store, folder_id)
    }

    pub(crate) fn verify_store(
        &self,
        store: &impl SecretStore,
        folder_id: &str,
    ) -> Result<(), TrialError> {
        let stored = Self::load(store, folder_id)?;
        let probe = self.test_record(folder_id)?;
        stored
            .check_record(folder_id, &probe)
            .map_err(|_| TrialError::KeyMissing)
    }

    pub(crate) fn forget(store: &impl SecretStore, folder_id: &str) -> Result<(), TrialError> {
        Ok(store.delete(&Self::account(folder_id))?)
    }

    fn test_record(&self, id: &str) -> Result<Vec<u8>, TrialError> {
        let target = SealTarget {
            context: test_context(id),
            meta: FIRST,
        };
        Ok(seal(&self.cipher_key(), &target, TEST_RECORD)?)
    }

    fn check_record(&self, id: &str, bytes: &[u8]) -> Result<(), TrialError> {
        let envelope = parse_envelope(bytes)?;
        check_schema(&envelope)?;
        let record = open(&self.cipher_key(), &test_context(id), &envelope)?;
        if record != TEST_RECORD {
            return Err(TrialError::Damaged("test record".to_owned()));
        }
        Ok(())
    }
}

/// What lies next to the data: the `WSRP` package the recovery key opens, and the file key encrypted
/// with the secret inside it.
#[derive(Clone)]
pub struct KeyPackage {
    pub recovery: Vec<u8>,
    pub wrapped_key: Vec<u8>,
}

fn wrapped_key_context(folder_id: &str) -> RecordContext<'_> {
    RecordContext {
        record_class: RecordClass::KeyEpoch,
        logical_record_id: "reduced/v1/file-key",
        project_id: Some(folder_id),
    }
}

pub(crate) const FIRST: RecordMeta = RecordMeta {
    key_epoch: 1,
    record_generation: 1,
    record_schema: 1,
};

pub(crate) fn check_schema(
    envelope: &worldscript_secure_storage::ParsedEnvelope<'_>,
) -> Result<(), TrialError> {
    let header = envelope.header();
    if header.record_schema != FIRST.record_schema || header.key_epoch != FIRST.key_epoch {
        return Err(TrialError::NewerFormat);
    }
    Ok(())
}

fn material_key(material: &RecoveryMaterial) -> Key {
    Key::from_bytes(&mut Zeroizing::new(*material.expose_secret()))
}

impl KeyPackage {
    fn new(
        recovery_key: &RecoveryKey,
        file_key: &FileKey,
        folder_id: &InstallationScopeId,
    ) -> Result<Self, TrialError> {
        let material = RecoveryMaterial::generate()?;
        let target = SealTarget {
            context: wrapped_key_context(folder_id.as_str()),
            meta: FIRST,
        };
        Ok(KeyPackage {
            recovery: wrap_recovery(&recovery_key.0, &material, folder_id)?,
            wrapped_key: seal(&material_key(&material), &target, file_key.0.as_slice())?,
        })
    }

    /// The file key, if `recovery_key` is the one of this folder.
    pub(crate) fn open(
        &self,
        recovery_key: &RecoveryKey,
        folder_id: &str,
    ) -> Result<FileKey, TrialError> {
        let damaged = || TrialError::Damaged("the copy of the key".to_owned());
        let opened = unwrap_recovery(&recovery_key.0, &self.recovery)?;
        if opened.source_installation_scope_id.as_str() != folder_id {
            return Err(damaged());
        }
        let envelope = parse_envelope(&self.wrapped_key)?;
        check_schema(&envelope)?;
        if envelope.header().record_generation != FIRST.record_generation {
            return Err(damaged());
        }
        let key = open(
            &material_key(&opened.material),
            &wrapped_key_context(folder_id),
            &envelope,
        );
        FileKey::from_slice(&Zeroizing::new(key.map_err(|_| damaged())?)).ok_or_else(damaged)
    }
}

/// Fresh keys that are nowhere on disk yet.
pub struct Prepared {
    folder_id: InstallationScopeId,
    recovery_key: RecoveryKey,
    package: KeyPackage,
    test_record: Vec<u8>,
}

fn test_context(folder_id: &str) -> RecordContext<'_> {
    RecordContext {
        record_class: RecordClass::ProjectMetadata,
        logical_record_id: "reduced/v1/recovery-test",
        project_id: Some(folder_id),
    }
}

impl Prepared {
    pub fn new() -> Result<Self, TrialError> {
        let folder_id = InstallationScopeId::from_random_bits(*random()?);
        let file_key = FileKey(random()?);
        let recovery_key = RecoveryKey::generate()?;
        let package = KeyPackage::new(&recovery_key, &file_key, &folder_id)?;
        let test_record = file_key.test_record(folder_id.as_str())?;
        Ok(Prepared {
            folder_id,
            recovery_key,
            package,
            test_record,
        })
    }

    pub fn recovery_key(&self) -> &RecoveryKey {
        &self.recovery_key
    }

    /// Proves that the writer has the recovery key: what they typed opens the copy of the file key,
    /// and that key opens a test record. Only the result can start a conversion.
    pub fn confirm(&self, typed: &str) -> Result<Confirmed, TrialError> {
        let id = self.folder_id.as_str();
        let confirmed = self.package.recover(id, typed)?;
        confirmed.file_key.check_record(id, &self.test_record)?;
        Ok(confirmed)
    }
}

/// Keys whose recovery key the writer has typed back.
pub struct Confirmed {
    pub(crate) folder_id: String,
    pub(crate) recovery_key: RecoveryKey,
    package: KeyPackage,
    pub(crate) file_key: FileKey,
}

impl Confirmed {
    pub fn folder_id(&self) -> &str {
        &self.folder_id
    }

    pub fn package(&self) -> &KeyPackage {
        &self.package
    }

    pub fn key(&self) -> crate::TrialKey {
        crate::TrialKey::new(self.folder_id.clone(), self.file_key.cipher_key())
    }

    /// Refuse to replace an unexpected entry, even when it has the right length.
    pub fn save(&self, store: &impl SecretStore) -> Result<(), TrialError> {
        self.file_key.save(store, self.folder_id())
    }

    pub fn verify_store(&self, store: &impl SecretStore) -> Result<(), TrialError> {
        self.file_key.verify_store(store, self.folder_id())
    }
}

impl KeyPackage {
    /// Recover in memory. A caller must check the recovered records before saving to a new store.
    pub fn recover(&self, folder_id: &str, typed: &str) -> Result<Confirmed, TrialError> {
        let recovery_key = RecoveryKey::parse(typed)?;
        let file_key = self.open(&recovery_key, folder_id)?;
        Ok(Confirmed {
            folder_id: folder_id.to_owned(),
            recovery_key,
            package: self.clone(),
            file_key,
        })
    }
}

use std::fmt;
use std::io;

use worldscript_secure_storage::{KdfError, KeyProviderError, RecoveryError};

/// Why a step did not happen. Every variant leaves the readable data as it was.
#[derive(Debug)]
pub enum TrialError {
    /// The folder does not say that it holds test data, or it holds a project that is not one.
    NotTestData,
    /// Another running copy of the app uses the folder.
    OpenElsewhere,
    /// The folder is encrypted already.
    AlreadyEncrypted,
    /// The folder is not encrypted.
    NotEncrypted,
    /// Not enough free space for a second copy.
    NotEnoughSpace {
        needed: u64,
        free: u64,
    },
    /// The original changed while it was being copied.
    ChangedMeanwhile(String),
    /// A link, a device or a name that is not text; copying it would be a guess.
    NotARegularFile(String),
    /// The key store works but has no key for this folder: ask for the recovery key.
    KeyMissing,
    /// The key store cannot be reached or refuses.
    KeyStore(KeyProviderError),
    /// Not a recovery key, or not the one of this folder.
    WrongRecoveryKey,
    /// A file is missing, was changed from outside, or belongs elsewhere.
    Damaged(String),
    /// Written by a newer version.
    NewerFormat,
    /// The operating system gave no random numbers.
    NoRandomness,
    Io(io::Error),
}

impl TrialError {
    /// A stable name for the app, which has the words for it.
    pub fn code(&self) -> &'static str {
        match self {
            TrialError::NotTestData => "not-test-data",
            TrialError::OpenElsewhere => "open-elsewhere",
            TrialError::AlreadyEncrypted => "already-encrypted",
            TrialError::NotEncrypted => "not-encrypted",
            TrialError::NotEnoughSpace { .. } => "not-enough-space",
            TrialError::ChangedMeanwhile(_) => "changed-meanwhile",
            TrialError::NotARegularFile(_) => "not-a-regular-file",
            TrialError::KeyMissing => "key-missing",
            TrialError::KeyStore(_) => "key-store",
            TrialError::WrongRecoveryKey => "wrong-recovery-key",
            TrialError::Damaged(_) => "damaged",
            TrialError::NewerFormat => "newer-format",
            TrialError::NoRandomness => "no-randomness",
            TrialError::Io(_) => "io",
        }
    }
}

impl fmt::Display for TrialError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            TrialError::NotEnoughSpace { needed, free } => {
                write!(f, "not enough space: {needed} bytes needed, {free} free")
            }
            TrialError::ChangedMeanwhile(path)
            | TrialError::NotARegularFile(path)
            | TrialError::Damaged(path) => write!(f, "{}: {path}", self.code()),
            TrialError::KeyStore(error) => write!(f, "key store: {error:?}"),
            TrialError::Io(error) => write!(f, "{error}"),
            _ => f.write_str(self.code()),
        }
    }
}

impl std::error::Error for TrialError {}

impl From<io::Error> for TrialError {
    fn from(error: io::Error) -> Self {
        TrialError::Io(error)
    }
}

impl From<KeyProviderError> for TrialError {
    fn from(error: KeyProviderError) -> Self {
        TrialError::KeyStore(error)
    }
}

impl From<RecoveryError> for TrialError {
    fn from(error: RecoveryError) -> Self {
        match error {
            RecoveryError::RandomnessUnavailable => TrialError::NoRandomness,
            RecoveryError::UnsupportedFormat | RecoveryError::Kdf(KdfError::UnsupportedProfile) => {
                TrialError::NewerFormat
            }
            RecoveryError::Corrupt(_) | RecoveryError::Kdf(_) => {
                TrialError::Damaged("recovery.wsrp".to_owned())
            }
            RecoveryError::WrongPassphraseOrTampered => TrialError::WrongRecoveryKey,
        }
    }
}

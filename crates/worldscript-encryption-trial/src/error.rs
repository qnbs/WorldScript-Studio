use std::fmt;
use std::io;
use worldscript_secure_storage::{KdfError, KeyProviderError, OpenError, RecoveryError, SealError};

/// Safe categories for callers. No supplied key or record contents enter an error.
#[derive(Debug)]
pub enum TrialError {
    /// The folder does not say that it holds test data, or it holds something that is not.
    NotTestData,
    /// Another running copy of the app, or another handle, uses the folder.
    OpenElsewhere,
    AlreadyEncrypted,
    NotEncrypted,
    /// Not enough free space for a second copy.
    NotEnoughSpace {
        needed: u64,
        free: u64,
    },
    /// The original or the index changed since it was read.
    ChangedMeanwhile(String),
    /// A link, a device or a name that is not text; copying it would be a guess.
    NotARegularFile(String),
    Io(io::Error),
    KeyMissing,
    KeyStore(KeyProviderError),
    /// Malformed input.
    WrongRecoveryKey,
    /// A valid-looking key failed authentication or the package was changed.
    RecoveryFailed,
    Damaged(String),
    NewerFormat,
    NoRandomness,
    InvalidRecord,
}

impl TrialError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::NotTestData => "not-test-data",
            Self::OpenElsewhere => "open-elsewhere",
            Self::AlreadyEncrypted => "already-encrypted",
            Self::NotEncrypted => "not-encrypted",
            Self::NotEnoughSpace { .. } => "not-enough-space",
            Self::ChangedMeanwhile(_) => "changed-meanwhile",
            Self::NotARegularFile(_) => "not-a-regular-file",
            Self::Io(_) => "io",
            Self::KeyMissing => "key-missing",
            Self::KeyStore(_) => "key-store",
            Self::WrongRecoveryKey => "wrong-recovery-key",
            Self::RecoveryFailed => "recovery-failed",
            Self::Damaged(_) => "damaged",
            Self::NewerFormat => "newer-format",
            Self::NoRandomness => "no-randomness",
            Self::InvalidRecord => "invalid-record",
        }
    }
}

impl fmt::Display for TrialError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.code())
    }
}

impl std::error::Error for TrialError {}

impl From<io::Error> for TrialError {
    fn from(error: io::Error) -> Self {
        Self::Io(error)
    }
}

impl From<KeyProviderError> for TrialError {
    fn from(error: KeyProviderError) -> Self {
        Self::KeyStore(error)
    }
}

impl From<OpenError> for TrialError {
    fn from(error: OpenError) -> Self {
        match error {
            OpenError::UnsupportedVersion(_) => Self::NewerFormat,
            _ => Self::Damaged("encrypted record".to_owned()),
        }
    }
}

impl From<SealError> for TrialError {
    fn from(error: SealError) -> Self {
        match error {
            SealError::RandomnessUnavailable => Self::NoRandomness,
            _ => Self::InvalidRecord,
        }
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
            RecoveryError::WrongPassphraseOrTampered => TrialError::RecoveryFailed,
        }
    }
}

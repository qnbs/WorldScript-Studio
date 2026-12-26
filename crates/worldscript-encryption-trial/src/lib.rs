//! Recovery and records for an isolated, synthetic desktop trial.
//! No filesystem access and no application dependency.

mod error;
mod keys;
mod records;

pub use error::TrialError;
pub use keys::{Confirmed, KeyPackage, Prepared, RecoveryKey};
pub use records::{TrialKey, FOLDERS};

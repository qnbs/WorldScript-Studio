//! The first encrypted project, with test data only (`docs/native/R15-REDUCED-PAPER.md`).
//!
//! A [`TrialRoot`] is a folder laid out like the app data (`projects/`, `snapshots/`, `images/`) that
//! carries a marker saying it holds test data. Without the marker nothing here reads or writes it, so
//! real projects cannot be converted. The way through:
//!
//! 1. [`Prepared::new`] makes the file key and the recovery key; nothing is on disk yet.
//! 2. [`Prepared::confirm`] takes the recovery key as the writer typed it and opens a test record.
//! 3. [`Conversion::run`] copies, reads back, compares, switches over and moves the old folders aside.
//! 4. [`EncryptedFolder::open`] opens it with the key store, [`EncryptedFolder::restore`] with the
//!    recovery key.
//!
//! [`TrialRoot::open`] finishes or removes what an interrupted conversion left behind.

mod convert;
mod disk;
mod error;
mod folder;
mod keys;
mod records;
mod root;
mod staged;

pub use convert::{Conversion, Step};
pub use disk::free_space;
pub use error::TrialError;
pub use folder::EncryptedFolder;
pub use keys::{Confirmed, KeyPackage, Prepared, RecoveryKey};
pub use records::{TrialKey, FOLDERS};
pub use root::{Form, TrialRoot, TEST_PROJECT_PREFIX, WRITERS_LOCK_FILE};

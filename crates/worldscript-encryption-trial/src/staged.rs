//! What an ended process may have left half written, and how it is told from anything else.

use std::fs;
use std::path::{Path, PathBuf};

use worldscript_secure_storage::envelope::{
    ENVELOPE_VERSION, HEADER_LEN, MAGIC, MAX_CIPHERTEXT_LEN, SUITE_AES_256_GCM_1, TAG_LEN,
};
use worldscript_secure_storage::recovery::{RECOVERY_MAGIC, RECOVERY_VERSION};
use worldscript_secure_storage::WSS_ARGON2ID_V1;

use crate::disk;
use crate::error::TrialError;
use crate::folder::{INDEX_FILE, RECOVERY_FILE, STAGED_INDEX_FILE, WRAPPED_KEY_FILE};
use crate::keys::FIRST;

/// Only a staged conversion may have these files. Never recursively remove an unknown directory.
pub(crate) fn remove_incomplete(dir: &Path) -> Result<(), TrialError> {
    for file in own_files(dir)? {
        fs::remove_file(file)?;
    }
    Ok(fs::remove_dir(dir)?)
}

/// The files of an encrypted folder, or a refusal when one of them is not from this version.
pub(crate) fn own_files(dir: &Path) -> Result<Vec<PathBuf>, TrialError> {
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
    Ok(files)
}

/// Ours by its name and by everything this version always writes the same. The process may have ended
/// while the file was written, so it may stop anywhere, also before the first byte. A format this
/// version does not write is refused, however much of the file is there.
pub(crate) fn check_staged_file(name: &str, bytes: &[u8]) -> Result<(), TrialError> {
    let numbered = name
        .strip_suffix(".wsr")
        .is_some_and(|n| n.parse::<u64>().is_ok());
    match name {
        RECOVERY_FILE => {
            let profile = WSS_ARGON2ID_V1;
            let format = [(4, RECOVERY_VERSION), (8, profile.profile_id)];
            check_start(bytes, RECOVERY_MAGIC, &format)?;
            // The same profile with other numbers in it is no newer format, and not ours either.
            let ours = agrees(bytes, 8, &profile.encode());
            ours.then_some(()).ok_or(TrialError::NotTestData)
        }
        INDEX_FILE | WRAPPED_KEY_FILE | STAGED_INDEX_FILE => check_record(bytes),
        _ if numbered => check_record(bytes),
        _ => Err(TrialError::NotTestData),
    }
}

/// The parts of a `WSR1` header that are the same in every record of a trial, and its length.
fn check_record(bytes: &[u8]) -> Result<(), TrialError> {
    let [.., epoch] = FIRST.key_epoch.to_be_bytes();
    check_start(
        bytes,
        MAGIC,
        &[
            (4, ENVELOPE_VERSION),
            (8, SUITE_AES_256_GCM_1),
            (12, 0),
            (16, u32::from(epoch)),
            (28, FIRST.record_schema),
        ],
    )?;
    let Some(length) = bytes.get(HEADER_LEN - 8..HEADER_LEN) else {
        return Ok(());
    };
    let length = length.iter().fold(0u64, |sum, b| sum << 8 | u64::from(*b));
    let written = (bytes.len() - HEADER_LEN) as u64;
    // More than the header announces is no interrupted write.
    if !(TAG_LEN as u64..=MAX_CIPHERTEXT_LEN).contains(&length) || written > length {
        return Err(TrialError::NotTestData);
    }
    Ok(())
}

/// As much of a field as was written.
fn agrees(bytes: &[u8], at: usize, field: &[u8]) -> bool {
    let written = bytes.get(at..).unwrap_or_default();
    written.starts_with(field) || field.starts_with(written)
}

fn check_start(bytes: &[u8], magic: [u8; 4], fields: &[(usize, u32)]) -> Result<(), TrialError> {
    if !agrees(bytes, 0, &magic) {
        return Err(TrialError::NotTestData);
    }
    if fields
        .iter()
        .any(|(at, value)| !agrees(bytes, *at, &value.to_be_bytes()))
    {
        return Err(TrialError::NewerFormat);
    }
    Ok(())
}

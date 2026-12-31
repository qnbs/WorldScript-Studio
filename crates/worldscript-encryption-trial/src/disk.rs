//! Small file operations that must survive the process ending at any moment.

use std::collections::BTreeSet;
use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use crate::error::TrialError;

const UNFINISHED: &str = "part";

/// Writes `bytes` to `path` so that afterwards either the old or the new content is there, never a
/// part of it, and the new content is on the disk.
///
/// The caller holds the folder alone, so new content already lying there is what a process that
/// ended while writing left behind. It never counted, and it must not block every later save.
pub(crate) fn replace(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let staged = path.with_extension(UNFINISHED);
    remove_if_there(&staged)?;
    create(&staged, bytes)?;
    promote(path)
}

/// Removes one file. A folder of that name is an error, and a link is removed, not followed.
pub(crate) fn remove_if_there(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
        _ => Ok(()),
    }
}

/// The second half of [`replace`]: the new content takes its place.
pub(crate) fn promote(path: &Path) -> io::Result<()> {
    fs::rename(path.with_extension(UNFINISHED), path)?;
    sync_parent(path)
}

/// Writes a file that must not exist yet.
pub(crate) fn create(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut file = OpenOptions::new().write(true).create_new(true).open(path)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    sync_parent(path)
}

pub(crate) fn sync_parent(path: &Path) -> io::Result<()> {
    path.parent().map_or(Ok(()), sync_dir)
}

/// Makes the names in `dir` durable. Windows has no such call for a program without special rights.
#[cfg(unix)]
pub(crate) fn sync_dir(dir: &Path) -> io::Result<()> {
    fs::File::open(dir)?.sync_all()
}

#[cfg(windows)]
pub(crate) fn sync_dir(_dir: &Path) -> io::Result<()> {
    Ok(())
}

pub(crate) fn is_dir(path: &Path) -> io::Result<bool> {
    kind(path).map(|kind| kind.is_some_and(|kind| kind.is_dir()))
}

pub(crate) fn is_file(path: &Path) -> io::Result<bool> {
    kind(path).map(|kind| kind.is_some_and(|kind| kind.is_file()))
}

pub(crate) fn exists(path: &Path) -> io::Result<bool> {
    kind(path).map(|kind| kind.is_some())
}

/// What `path` itself is, without following a link; `None` when there is nothing.
fn kind(path: &Path) -> io::Result<Option<fs::FileType>> {
    match fs::symlink_metadata(path) {
        Ok(metadata) => Ok(Some(metadata.file_type())),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

/// What lies below some folders, as `folder/…` with `/` between the parts.
#[derive(Default)]
pub(crate) struct Tree {
    pub(crate) files: Vec<String>,
    /// Also the empty ones, and the folders themselves.
    pub(crate) directories: Vec<String>,
}

/// Every regular file and every directory of `root/folder`, sorted.
pub(crate) fn tree(root: &Path, folders: &[&str]) -> Result<Tree, TrialError> {
    let mut found = Tree::default();
    for folder in folders {
        if is_dir(&root.join(folder))? {
            collect(root, folder, &mut found)?;
        } else if exists(&root.join(folder))? {
            return Err(TrialError::NotARegularFile((*folder).to_owned()));
        }
    }
    found.files.sort();
    found.directories.sort();
    Ok(found)
}

fn collect(root: &Path, folder: &str, found: &mut Tree) -> Result<(), TrialError> {
    found.directories.push(folder.to_owned());
    for entry in fs::read_dir(root.join(folder))? {
        let entry = entry?;
        let name = entry.file_name();
        let refuse = || TrialError::NotARegularFile(format!("{folder}/{}", name.to_string_lossy()));
        let path = format!("{folder}/{}", name.to_str().ok_or_else(refuse)?);
        let kind = entry.file_type()?;
        if kind.is_dir() {
            collect(root, &path, found)?;
        } else if kind.is_file() {
            found.files.push(path);
        } else {
            return Err(refuse());
        }
    }
    Ok(())
}

/// Bytes this user can still write to the volume that holds `dir`.
#[cfg(unix)]
pub fn free_space(dir: &Path) -> io::Result<u64> {
    let volume = rustix::fs::statvfs(dir)?;
    Ok(volume.f_bavail.saturating_mul(volume.f_frsize))
}

#[cfg(windows)]
pub fn free_space(dir: &Path) -> io::Result<u64> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;

    let wide: Vec<u16> = dir.as_os_str().encode_wide().chain([0]).collect();
    let mut free = 0u64;
    // SAFETY: `wide` ends with a zero and outlives the call; the two unused results may be null.
    let done = unsafe {
        GetDiskFreeSpaceExW(
            wide.as_ptr(),
            &mut free,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    };
    if done == 0 {
        Err(io::Error::last_os_error())
    } else {
        Ok(free)
    }
}

/// Destructive operations admit only the exact file and directory set, including empty directories.
pub(crate) fn require_layout(dir: &Path, expected: &Tree) -> Result<(), TrialError> {
    if is_dir(dir)? && entries_below(dir)? == layout_entries(dir, expected)? {
        Ok(())
    } else {
        Err(TrialError::NotTestData)
    }
}

/// The same for what an interrupted deletion left: some of it may be gone, nothing may be added.
pub(crate) fn require_rest_of(dir: &Path, expected: &Tree) -> Result<(), TrialError> {
    let ours = entries_below(dir)?.is_subset(&layout_entries(dir, expected)?);
    ours.then_some(()).ok_or(TrialError::NotTestData)
}

/// A path, and whether it is a folder: a file in the place of a folder is not the same thing.
type Entries = BTreeSet<(PathBuf, bool)>;

/// Every file and folder below `dir`. A link or a device is refused, not followed.
fn entries_below(dir: &Path) -> Result<Entries, TrialError> {
    let mut found = BTreeSet::new();
    let mut pending = vec![dir.to_owned()];
    while let Some(parent) = pending.pop() {
        for entry in fs::read_dir(parent)? {
            let entry = entry?;
            let kind = entry.file_type()?;
            if kind.is_dir() {
                pending.push(entry.path());
            } else if !kind.is_file() {
                return Err(TrialError::NotTestData);
            }
            found.insert((entry.path(), kind.is_dir()));
        }
    }
    Ok(found)
}

fn layout_entries(dir: &Path, expected: &Tree) -> Result<Entries, TrialError> {
    let mut entries = Entries::new();
    let files = expected.files.iter().map(|path| (path, false));
    let directories = expected.directories.iter().map(|path| (path, true));
    for (path, mut is_dir) in files.chain(directories) {
        let mut path = Path::new(path);
        while !path.as_os_str().is_empty() {
            entries.insert((dir.join(path), is_dir));
            path = path.parent().ok_or(TrialError::NotTestData)?;
            is_dir = true;
        }
    }
    Ok(entries)
}

pub(crate) fn require_entries(dir: &Path, allowed: &[String]) -> Result<(), TrialError> {
    let mut missing = allowed.len();
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        if entry.file_type()?.is_symlink()
            || !allowed.iter().any(|a| entry.file_name() == a.as_str())
        {
            return Err(TrialError::NotTestData);
        }
        missing -= 1;
    }
    if missing != 0 {
        return Err(TrialError::NotTestData);
    }
    Ok(())
}

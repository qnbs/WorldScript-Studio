//! From readable to encrypted in the five steps of the paper.

use std::fs;
use std::io;
use std::path::Path;

use worldscript_secure_storage::secure_store::SecretStore;

use crate::disk::{self, Tree};
use crate::error::TrialError;
use crate::folder::EncryptedFolder;
use crate::keys::Confirmed;
use crate::records::FOLDERS;
use crate::root::{size_of, Form, TrialRoot};

/// Kept free beyond the copy itself.
const RESERVE: u64 = 64 * 1024 * 1024;

/// What has just been done. A test ends the process at each of them.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Step {
    /// 1: there is space, and no other copy of the app has the folder open.
    Alone,
    /// The new folder is there, with the copy of its key; the key is in the key store.
    KeyStored,
    /// 2: the first file is written, the others are not.
    FirstFileCopied,
    Copied,
    /// 3: every file was read back and is the same; the recovery key opened the copy.
    Compared,
    /// Older versions can no longer open the folder; the second comparison is done.
    ShutOut,
    /// The new state file lies next to its place.
    SwitchPrepared,
    /// 4: the encrypted copy counts.
    Switched,
    /// 5: one of the old folders is moved aside.
    FirstFolderMoved,
    Done,
}

impl Step {
    pub const ALL: [Step; 10] = [
        Step::Alone,
        Step::KeyStored,
        Step::FirstFileCopied,
        Step::Copied,
        Step::Compared,
        Step::ShutOut,
        Step::SwitchPrepared,
        Step::Switched,
        Step::FirstFolderMoved,
        Step::Done,
    ];

    /// Whether the encrypted copy counts once this step is done.
    pub fn is_after_switch(self) -> bool {
        matches!(self, Step::Switched | Step::FirstFolderMoved | Step::Done)
    }
}

/// One conversion, with what it needs from outside.
pub struct Conversion<'a, S: SecretStore> {
    pub root: &'a TrialRoot,
    pub store: &'a S,
    pub keys: &'a Confirmed,
    /// [`free_space`](crate::free_space), or a stand-in for a full disk.
    pub free_space: fn(&Path) -> io::Result<u64>,
}

impl<S: SecretStore> Conversion<'_, S> {
    /// Encrypts the folder and tells `after` about every step. When it fails before the switch, the
    /// unfinished copy is removed by the next [`TrialRoot::open`] and the readable data is untouched.
    pub fn run(&self, mut after: impl FnMut(Step)) -> Result<(), TrialError> {
        if self.root.form()? != Form::Readable {
            return Err(TrialError::AlreadyEncrypted);
        }
        self.root.check_test_projects()?;
        self.root.remove_unfinished(self.store)?;
        // Held to the end, so no older version can be writing while the data is copied.
        let writers = self.root.hold_writers_lock()?;
        let original = self.original()?;
        self.check_space(&original.files)?;
        after(Step::Alone);

        let id = &self.keys.folder_id;
        self.root.stage_switch(id)?;
        self.copy(original, &mut after)?;
        self.compare()?;
        after(Step::Compared);

        self.root.shut_out_older_versions(&writers)?;
        // Again, because a sync tool knows none of the locks.
        self.compare()?;
        after(Step::ShutOut);

        after(Step::SwitchPrepared);
        self.compare()?;
        self.root.switch(id)?;
        after(Step::Switched);

        self.root.move_aside(id, FOLDERS[0])?;
        after(Step::FirstFolderMoved);
        drop(writers);
        self.root.finish(id)?;
        after(Step::Done);
        Ok(())
    }

    fn original(&self) -> Result<Tree, TrialError> {
        disk::tree(self.root.dir(), &FOLDERS)
    }

    fn check_space(&self, files: &[String]) -> Result<(), TrialError> {
        let size = size_of(self.root.dir(), files)?;
        let needed = size.saturating_add(size / 10).saturating_add(RESERVE);
        let free = (self.free_space)(self.root.dir())?;
        if free < needed {
            return Err(TrialError::NotEnoughSpace { needed, free });
        }
        Ok(())
    }

    fn copy(&self, original: Tree, after: &mut impl FnMut(Step)) -> Result<(), TrialError> {
        let mut folder = EncryptedFolder::start(self.root, self.keys)?;
        self.keys.save(self.store)?;
        after(Step::KeyStored);
        for (at, path) in original.files.iter().enumerate() {
            folder.write_content(path, &fs::read(self.root.dir().join(path))?)?;
            if at == 0 {
                after(Step::FirstFileCopied);
            }
        }
        folder.commit_original(original.directories)?;
        after(Step::Copied);
        Ok(())
    }

    /// Opens the copy from disk with the recovery key and compares every file with the original.
    fn compare(&self) -> Result<(), TrialError> {
        let folder = EncryptedFolder::reopen(self.root, self.keys)?;
        // The key store must know the same key, or the next start could not open the folder.
        self.keys.verify_store(self.store)?;
        let Tree { files, directories } = self.original()?;
        if !folder.files().eq(files.iter().map(String::as_str))
            || folder.original_directories() != directories
        {
            return Err(TrialError::ChangedMeanwhile("the list of files".to_owned()));
        }
        for path in &files {
            if folder.read(path)? != fs::read(self.root.dir().join(path))? {
                return Err(TrialError::ChangedMeanwhile(path.clone()));
            }
        }
        Ok(())
    }
}

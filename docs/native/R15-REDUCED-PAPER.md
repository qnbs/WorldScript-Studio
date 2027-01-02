# R-15, reduced: optional encryption of desktop projects

**Decided by the maintainer on 2026-12-24, see the end. Nothing is enabled.** Point B of #1520; it would replace gates 4 to 7 of the
[full contract](R15-SECURE-STORAGE-CONTRACT.md).

The encrypted library backup can be restored as of 1.29.13 (#1528). The next step uses synthetic data only.

## What it would do

The writer can turn encryption on in the desktop app. It is off by default. It covers three folders of the app data: `projects/`
(text, research files, story index), `snapshots/` (versions) and `images/`. They are then unreadable without the key. The web
app keeps its own passphrase encryption.

**Keys.** One random key encrypts the files (AES-256-GCM, existing `WSR1` format). It lies in the system's key store:
Keychain, Credential Manager or, on Linux, the Secret Service. Without a key store, encryption is not offered.
The app also creates a recovery key and shows it once. It opens the existing `WSRP` package, which holds a random 32-byte
secret; a copy of the file key lies next to the data, encrypted with that secret. This last link is new: the contract keeps
file keys out of `WSRP` itself and leaves the restore open.
**Conversion starts only after the writer has typed the recovery key back and the app has opened a test record with it.**

**Conversion.** The app must be the only running copy: it holds the exclusive form of `writers.lock` and blocks editing.

1. Check free space for a second copy, with reserve.
2. Write an encrypted copy of all three folders into one new folder and flush it to disk.
3. Read the whole copy back, decrypt it and compare every file with the original. Test the recovery key again.
4. Switch over by replacing one small state file that names the current folder. This is the only moment that counts.
5. Move the three old folders aside, show them in the app with their size, and delete them only when the writer confirms.

Changing the key and turning encryption off are the same five steps with a different source and target.

## When something goes wrong

| Situation                              | What happens                                                                                                                                                                   |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Crash before the switch                | The original is current and untouched. The next start, again alone, removes the unfinished copy and offers to begin again.                                                     |
| Crash after the switch                 | The encrypted copy is current and was fully checked. The next start finishes step 5. The old copy is still there.                                                              |
| Key store empty, locked or new machine | The app asks for the recovery key and stores the file key again. It never creates an empty project in place of the unreadable one.                                             |
| Key **and** recovery key lost          | The text cannot be recovered by anyone. The app says so and leaves the files alone.                                                                                            |
| Going back to an older version         | Turn encryption off first. An older version must refuse the encrypted folder and must not see the old copy, or it would go on writing there. The first step has to prove both. |

## Can D3 and H1b go?

**Yes, with your confirmation**, because D3 is your rule of 2026-10-15.

- **D3** demands protection against another program of the same user that swaps files between check and deletion, or your
  explicit acceptance of that threat. This paper asks for the acceptance. Section 2.2 already excludes a compromised
  account and programs that can read the app's memory. A program that can only change files is not named there, so the
  contract would have to say it plainly: **such a program can damage or delete projects, encrypted or not.**
- **What must stay is protection against accidents**, such as a second app window or a sync tool. The exclusive lock, a
  folder name unique to each conversion and the writer's confirmation cover the app itself. A sync tool ignores the lock;
  step 3 and a second comparison just before the switch catch what it changes.
- **H1b** (automatic removal of leftover files in shared folders) has no purpose here. The app deletes only its own
  unfinished copy and, when asked, the old one.

**The contract shrinks.** Sections 2 to 4, 6 (file format), 8.2.1 (recovery), 8.2.5 (key store access) and 14 stay. Sections 8.2,
8.2.2 and 12 have to be rewritten, because they refer to the anchor of 5.3. Sections 5.3 to 5.5, 9 to 11 and the journal
documents become history.

**This gives up one property:** someone who can write to the disk could put back an older encrypted copy, and the app
would not notice. The full contract detects this. For a novel I consider that acceptable.

## What speaks against it

1. **It creates a new way to lose a novel.** Today no lost key can do that. For most writers, loss is worse than being read.
2. **The system already does it better.** FileVault, BitLocker and LUKS also cover temporary files, the web view and swap,
   at no risk to the project. Ours helps only without disk encryption, or when the app folder is copied or synced.
3. **It would not cover everything.** The desktop web view keeps own databases, such as scene
   versions and the search index across projects. The Pandoc
   export writes the manuscript as readable `book.md` into the temporary folder. Exports stay readable by design. The app
   would have to say so, or it promises too much. On an SSD, deleting the old copy does not guarantee that it is gone.
4. **The key store is no wall inside the account.** On Linux, an unlocked Secret Service answers every program of the user.
5. **It costs permanently.** Every later storage change, also #836 and a possible Qt app, must handle both forms.

Points 1 and 2 are why I would not enable this for users soon. They do not forbid a trial with test data.

## First step, if you agree

One test project is stored, closed, opened and restored encrypted in the desktop app, behind a switch that is off and
refuses real projects. It is done when these are proven in CI on Linux, Windows and macOS: ending the process at each of the five
steps, a missing key, the recovery key on a fresh profile, and 1.29.12 opened on the encrypted folder.

### Isolated trials approved on 2026-12-26

The first Rust change tests keys and encrypted records in memory. The Core workspace alone includes
`worldscript-encryption-trial`. Its default tests use an in-memory store. Hosted jobs use a separate test service.
The desktop app has no dependency on either the trial or secure storage. Nothing here opens a data directory.

The second Rust change tests conversion and interrupted writes in a marked synthetic directory.
Loss of the state file after switching preserves both copies and the key. An older complete authenticated
copy is an accepted limitation. Mixing individual records from different saves fails. Process termination
tests cannot establish safety under power loss. The desktop command and settings control follow separately.

### What the second change does

`crates/worldscript-encryption-trial` converts a folder laid out like the app data and opens it again. It refuses any
folder that does not carry its test marker. Two choices the paper had left open:

- **How an older version is kept out.** From 1.29.7 on, the app opens the lock file `writers.lock` when it starts, creates it when it is
  missing, and stops when neither works. Just before the switch, a folder takes the place of that file, so these versions refuse with their own message and touch
  nothing. After the switch, a file takes the place of `projects/`, `snapshots/` and `images/`. Even older versions can then
  neither find nor create a project there. Tried with the published Linux packages
  ([run 51832876384](https://github.com/qnbs/WorldScript-Studio/actions/runs/51832876384)): 1.29.12 and 1.29.7 say that the
  project cannot be read and stop. 1.29.6 starts as if there were no project, and a new one begun there is not stored. All
  three left every file of the encrypted folder as it was.
- **What the encrypted folder shows without the key:** how many files there are and how large they are, but no names.

If the file that names the current folder is lost after the switch, the crate stops and removes nothing, also when the
process ended before the first readable folder was moved aside. Only one handle can write at a time, a save counts once the
index names it, and deleting checks every file first: a file nobody encrypted, or a readable copy that no longer equals the
encrypted one, stops it. What was checked is set aside with one rename before it is deleted, so a removal that a key store
or a disk interrupted goes on the next time. An unfinished file is removed only when its beginning is one this version
writes; a newer format is refused and kept.

A save that was cut off can leave one unreadable record behind. It is never read and never overwritten, but because nobody can
say what it is, the trial folder can then only be deleted by hand.

## Decided on 2026-12-24

1. **Order:** the encrypted backup gets its way back into the app first (#1525). After that comes the trial, with test
   data only. Encryption for users needs its own go-ahead.
2. **D3 and H1b are dropped.** The accident protection described above stays: the exclusive lock, a folder name of its own
   for each conversion, the writer's confirmation and the second comparison before the switch.
3. **Accepted:** the app does not notice when someone puts back an older encrypted copy.

use worldscript_encryption_trial::{Confirmed, Prepared, RecoveryKey, TrialError, TrialKey};
use worldscript_secure_storage::secure_store::{MemorySecretStore, SecretStore};

const FILE: &str = "projects/trial/text";

fn code<T>(result: Result<T, TrialError>) -> &'static str {
    result.err().map_or("ok", |error| error.code())
}

fn confirmed() -> Confirmed {
    let prepared = Prepared::new().expect("keys");
    prepared
        .confirm(&prepared.recovery_key().in_groups())
        .expect("confirmed")
}
#[test]
fn nothing_starts_before_the_recovery_key_was_typed_back() {
    let prepared = Prepared::new().expect("keys");
    let other = Prepared::new().expect("keys");
    let wrong = other.recovery_key().in_groups();
    assert_eq!(code(prepared.confirm(&wrong)), "recovery-failed");
    assert_eq!(code(prepared.confirm("")), "wrong-recovery-key");
    assert!(prepared
        .confirm(&prepared.recovery_key().in_groups())
        .is_ok());
    assert!(format!("{:?}", prepared.recovery_key()) == "RecoveryKey(<hidden>)");
}

#[test]
fn the_recovery_key_forgives_what_paper_does_to_it() {
    let shown = "0123-4567-89AB-CDEF-GHJK-MNPQ-RSTV-WXYZ";
    let typed = "o1 23 4567 89ab cdef ghjk mnpq rstv wxyz";
    let read = |text: &str| {
        RecoveryKey::parse(text)
            .expect("a key")
            .in_groups()
            .to_string()
    };
    assert_eq!(read(typed), shown);
    assert_eq!(
        code(RecoveryKey::parse(&format!("{shown}0"))),
        "wrong-recovery-key"
    );
    assert_eq!(
        code(RecoveryKey::parse(&shown.replace('Z', "U"))),
        "wrong-recovery-key"
    );
}

#[test]
fn the_store_must_return_the_exact_key_and_a_conflict_is_preserved() {
    let store = MemorySecretStore::new();
    let keys = confirmed();
    assert_eq!(code(keys.verify_store(&store)), "key-missing");
    store.set_unavailable(true);
    assert_eq!(code(keys.save(&store)), "key-store");
    store.set_unavailable(false);
    store.set_read_only(true);
    assert_eq!(code(keys.save(&store)), "key-store");
    store.set_read_only(false);
    keys.save(&store).expect("stored");
    let account = &store.accounts()[0];
    for wrong in [&[7; 32][..], &[9; 31][..]] {
        store.put_raw(account, wrong);
        assert_eq!(code(keys.verify_store(&store)), "key-missing");
        assert_eq!(code(keys.save(&store)), "key-missing");
        assert!(store
            .get(account)
            .unwrap()
            .is_some_and(|v| v.as_slice() == wrong));
    }
}

#[test]
fn a_new_profile_can_recover_then_reopen_without_the_paper_key() {
    let prepared = Prepared::new().unwrap();
    let typed = prepared.recovery_key().in_groups();
    let keys = prepared.confirm(&typed).unwrap();
    let id = keys.folder_id().to_owned();
    let package = keys.package().clone();
    let bytes = keys.key().seal(FILE, 1, b"test").unwrap();
    drop(keys);
    drop(prepared);
    let store = MemorySecretStore::new();
    assert_eq!(code(TrialKey::load(&store, &id)), "key-missing");
    let recovered = package.recover(&id, &typed).unwrap();
    assert!(recovered.key().open(FILE, 1, &bytes).unwrap() == b"test");
    recovered.save(&store).unwrap();
    drop(recovered);
    let key = TrialKey::load(&store, &id).unwrap();
    assert!(key.open(FILE, 1, &bytes).unwrap() == b"test");
}

#[test]
fn recovery_distinguishes_unsupported_and_corrupt_packages_from_input_errors() {
    let prepared = Prepared::new().unwrap();
    let typed = prepared.recovery_key().in_groups();
    let keys = prepared.confirm(&typed).unwrap();
    let id = keys.folder_id();
    let mut package = keys.package().clone();
    package.recovery[8..12].copy_from_slice(&u32::MAX.to_be_bytes());
    assert_eq!(code(package.recover(id, &typed)), "newer-format");
    // WSRP intentionally combines damage to a recognized v1 package with a wrong key.
    package.recovery.truncate(8);
    assert_eq!(code(package.recover(id, &typed)), "recovery-failed");
    package.recovery.truncate(5);
    assert_eq!(code(package.recover(id, &typed)), "newer-format");
    let mut package = keys.package().clone();
    assert_eq!(code(package.recover("other", &typed)), "damaged");
    *package.wrapped_key.last_mut().unwrap() ^= 1;
    assert_eq!(code(package.recover(id, &typed)), "damaged");
    assert_eq!(code(package.recover(id, "")), "wrong-recovery-key");
}

#[test]
fn the_same_key_under_another_folder_id_cannot_open_the_record() {
    let store = MemorySecretStore::new();
    let source = confirmed();
    source.save(&store).unwrap();
    let raw = store.get(&store.accounts()[0]).unwrap().unwrap();
    let other = confirmed();
    let id = other.folder_id();
    assert_ne!(id, source.folder_id());
    store.set(&format!("folder-{id}"), &raw).unwrap();
    let same_key = TrialKey::load(&store, id).unwrap();
    let bytes = source.key().seal(FILE, 1, b"test").unwrap();
    assert!(source.key().open(FILE, 1, &bytes).is_ok());
    assert_eq!(code(same_key.open(FILE, 1, &bytes)), "damaged");
}

#[test]
fn a_record_is_bound_to_its_path_folder_and_expected_generation() {
    let key = confirmed().key();
    let other = confirmed().key();
    for path in [FILE, "images/a.bin", "snapshots/1.snap"] {
        let mut bytes = key.seal(path, 2, b"test").unwrap();
        assert!(key.open(path, 2, &bytes).unwrap() == b"test");
        assert_eq!(code(key.open(path, 3, &bytes)), "damaged");
        assert_eq!(code(key.open("projects/other", 2, &bytes)), "damaged");
        assert_eq!(code(other.open(path, 2, &bytes)), "damaged");
        *bytes.last_mut().unwrap() ^= 1;
        assert_eq!(code(key.open(path, 2, &bytes)), "damaged");
    }
    for path in [
        "projects/..",
        "images//a",
        "images/./b",
        "images/\\a",
        "snapshots/C:/a",
        "projects/a\0b",
        "/tmp/file",
        "elsewhere/path",
    ] {
        assert_eq!(code(key.seal(path, 1, b"x")), "invalid-record");
    }
}

#[test]
fn authenticated_but_unsupported_schema_and_epoch_are_refused() {
    use worldscript_secure_storage::{
        seal, Key, RecordClass, RecordContext, RecordMeta, SealTarget,
    };
    let keys = confirmed();
    let store = MemorySecretStore::new();
    keys.save(&store).unwrap();
    let mut raw = store.get(&store.accounts()[0]).unwrap().unwrap();
    let key = Key::from_bytes(raw.as_mut_slice().try_into().expect("key size"));
    for (record_schema, key_epoch) in [(2, 1), (1, 2)] {
        let target = SealTarget {
            context: RecordContext {
                record_class: RecordClass::Project,
                logical_record_id: FILE,
                project_id: Some(keys.folder_id()),
            },
            meta: RecordMeta {
                key_epoch,
                record_generation: 1,
                record_schema,
            },
        };
        let bytes = seal(&key, &target, b"test").unwrap();
        assert_eq!(code(keys.key().open(FILE, 1, &bytes)), "newer-format");
    }
}

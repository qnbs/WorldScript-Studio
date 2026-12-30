//! The whole way with the real key store of the operating system. Ignored by default, so that a
//! normal test run never touches the key store of the person who runs it.
#![cfg(feature = "platform-keystore")]

mod common;

use common::{decrypted_files, readable_files, TempDir};
use worldscript_encryption_trial::{
    free_space, Conversion, EncryptedFolder, Form, Prepared, TrialKey, TrialRoot,
};
use worldscript_secure_storage::secure_store::{PlatformSecretStore, SecretStore};

fn store(name: &str) -> PlatformSecretStore {
    let service = format!("worldscript-encryption-trial-{name}-{}", std::process::id());
    PlatformSecretStore::with_service(&service).expect("a name of its own")
}

#[test]
#[ignore = "uses the key store of the operating system"]
fn the_whole_way_with_the_real_key_store() {
    let dir = TempDir::with_test_data("platform");
    let before = readable_files(&dir.0);
    let first = store("first");
    let prepared = Prepared::new().expect("keys");
    let shown = prepared.recovery_key().in_groups();
    let root = TrialRoot::open(&dir.0, &first).expect("open");
    let conversion = Conversion {
        root: &root,
        store: &first,
        keys: &prepared.confirm(&shown).expect("the right key"),
        free_space,
    };
    conversion.run(|_| ()).expect("encrypted");
    drop(root);

    let root = TrialRoot::open(&dir.0, &first).expect("open again");
    let Form::Encrypted { folder_id } = root.form().expect("form") else {
        panic!("encrypted");
    };
    let folder = EncryptedFolder::open(&root, &first).expect("the key is in the key store");
    assert_eq!(decrypted_files(&folder), before);

    drop(folder);
    let fresh = store("fresh");
    let missing = EncryptedFolder::open(&root, &fresh).err();
    assert_eq!(missing.map(|error| error.code()), Some("key-missing"));
    let folder = EncryptedFolder::restore(&root, &fresh, &shown).expect("restored");
    assert_eq!(decrypted_files(&folder), before);

    for used in [&first, &fresh] {
        used.delete(&format!("folder-{folder_id}"))
            .expect("tidied up");
    }
}

#[test]
#[ignore = "uses the key store of the operating system"]
fn recover_and_reopen_in_separate_test_services() {
    let prepared = Prepared::new().unwrap();
    let typed = prepared.recovery_key().in_groups();
    let keys = prepared.confirm(&typed).unwrap();
    let id = keys.folder_id();
    let path = "images/cover";
    let bytes = keys.key().seal(path, 1, b"test").unwrap();
    let recovered = keys.package().recover(id, &typed).unwrap();
    for (name, source) in [("keys-first", &keys), ("keys-fresh", &recovered)] {
        let store = store(name);
        source.save(&store).expect("store and check");
        let result = TrialKey::load(&store, id).and_then(|key| key.open(path, 1, &bytes));
        store
            .delete(&format!("folder-{id}"))
            .expect("test entry removed");
        assert!(result.is_ok_and(|v| v == b"test"));
    }
}

//! Only hosted jobs explicitly opt into using the platform store.
#![cfg(feature = "platform-keystore")]

use worldscript_encryption_trial::{Prepared, TrialKey};
use worldscript_secure_storage::secure_store::{PlatformSecretStore, SecretStore};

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
    for (name, source) in [("first", &keys), ("fresh", &recovered)] {
        let service = format!("worldscript-encryption-trial-{name}-{}", std::process::id());
        let store = PlatformSecretStore::with_service(&service).expect("test service");
        source.save(&store).expect("store and check");
        let result = TrialKey::load(&store, id).and_then(|key| key.open(path, 1, &bytes));
        store
            .delete(&format!("folder-{id}"))
            .expect("test entry removed");
        assert!(result.is_ok_and(|v| v == b"test"));
    }
}

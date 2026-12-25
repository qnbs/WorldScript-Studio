//! Encrypts a trial folder made of the project file given, for a run of an older version on it.
use std::path::Path;
use worldscript_encryption_trial::{free_space, Conversion, Prepared, TrialRoot};
use worldscript_secure_storage::secure_store::MemorySecretStore;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let (dir, project) = (Path::new(&args[1]), std::fs::read_to_string(&args[2]).unwrap());
    let store = MemorySecretStore::new();
    TrialRoot::create(dir, "encryption-trial-1", &project).unwrap();
    std::fs::create_dir(dir.join("config")).unwrap();
    std::fs::write(dir.join("config/active-project-id.txt"), "encryption-trial-1").unwrap();
    if args.get(3).is_some_and(|arg| arg == "readable") {
        return;
    }
    let root = TrialRoot::open(dir, &store).unwrap();
    let keys = Prepared::new().unwrap();
    let shown = keys.recovery_key().in_groups();
    let keys = keys.confirm(&shown).unwrap();
    let conversion = Conversion { root: &root, store: &store, keys: &keys, free_space };
    conversion.run(|step| println!("{step:?}")).unwrap();
}

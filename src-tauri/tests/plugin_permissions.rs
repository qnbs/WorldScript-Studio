//! Every plugin command the app calls must be allowed by the shipped capabilities. A missing
//! permission is not a build error: the packaged app refuses the call while it runs, as it did
//! with `process|restart` after an update.
//!
//! `plugin-commands.json` is derived from the source (scripts/tauri-plugin-commands.mjs, kept
//! current by tests/unit/tauriPluginCommands.test.ts); what a permission allows comes from the
//! manifests that `tauri-build` collects from the plugins in the lock file.

use serde_json::Value;
use std::collections::BTreeSet;

const CAPABILITIES: &str = include_str!("../capabilities/default.json");
const CALLED: &str = include_str!("../plugin-commands.json");

fn manifests() -> Value {
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/gen/schemas/acl-manifests.json"
    );
    serde_json::from_str(&std::fs::read_to_string(path).expect("tauri-build wrote the manifests"))
        .expect("the manifests parse")
}

/// The commands a permission such as `fs:allow-mkdir` or `core:default` allows, as `fs|mkdir`.
fn commands_of(manifests: &Value, permission: &str) -> Vec<String> {
    let (plugin, name) = permission.rsplit_once(':').expect("plugin:permission");
    let manifest = &manifests[plugin];
    assert!(manifest.is_object(), "no plugin {plugin}");
    let set = if name == "default" {
        &manifest["default_permission"]
    } else {
        &manifest["permission_sets"][name]
    };
    if let Some(members) = set["permissions"].as_array() {
        return members
            .iter()
            .map(|member| member.as_str().expect("a name"))
            .flat_map(|member| {
                let full = if member.contains(':') {
                    member.to_string()
                } else {
                    format!("{plugin}:{member}")
                };
                commands_of(manifests, &full)
            })
            .collect();
    }
    let allowed = manifest["permissions"][name]["commands"]["allow"]
        .as_array()
        .unwrap_or_else(|| panic!("no permission {permission}"));
    let short = plugin.strip_prefix("core:").unwrap_or(plugin);
    allowed
        .iter()
        .map(|command| format!("{short}|{}", command.as_str().expect("a name")))
        .collect()
}

fn granted_permissions() -> Vec<String> {
    let capabilities: Value = serde_json::from_str(CAPABILITIES).expect("capabilities parse");
    capabilities["permissions"]
        .as_array()
        .expect("a list")
        .iter()
        .map(|entry| entry.as_str().or(entry["identifier"].as_str()))
        .map(|name| name.expect("a permission has a name").to_string())
        .collect()
}

fn refused(permissions: &[String]) -> Vec<String> {
    let manifests = manifests();
    let allowed: BTreeSet<String> = permissions
        .iter()
        .flat_map(|permission| commands_of(&manifests, permission))
        .collect();
    let called: Vec<String> = serde_json::from_str(CALLED).expect("the list parses");
    assert!(
        called.len() > 20,
        "the list of called commands is incomplete"
    );
    called
        .into_iter()
        .filter(|command| !allowed.contains(command))
        .collect()
}

#[test]
fn every_called_plugin_command_is_allowed() {
    assert_eq!(refused(&granted_permissions()), Vec::<String>::new());
}

#[test]
fn a_missing_permission_is_noticed() {
    let without: Vec<String> = granted_permissions()
        .into_iter()
        .filter(|name| name != "process:allow-restart" && name != "fs:allow-write-file")
        .collect();
    assert_eq!(refused(&without), ["fs|write_file", "process|restart"]);
}

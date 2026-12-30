// Copyright 2019-2023 Tauri Programme within The Commons Conservancy
// SPDX-License-Identifier: Apache-2.0
// SPDX-License-Identifier: MIT
// Scoped desktop vendor patch for #1571 (RUSTSEC-2026-0724): uses notify-rust 4.19 + zbus >= 6.9.0.

use serde::{Deserialize, Serialize};
use tauri::{
    command,
    plugin::{self, PermissionState, TauriPlugin},
    AppHandle, Runtime,
};

// QNBS-v3: upstream tauri-plugin-notification 2.8.1 JS bridge that overrides window.Notification so @tauri-apps/plugin-notification's sendNotification/requestPermission/isPermissionGranted route to the Rust commands below.
const INIT_SCRIPT: &str = r#"!function(){"use strict";async function i(i,n={},t){return window.__TAURI_INTERNALS__.invoke(i,n,t)}"function"==typeof SuppressedError&&SuppressedError,function(){let n=!1,t="default";function o(i){n=!0,window.Notification.permission=i,n=!1}window.Notification=function(n,t){const o=t||{};!async function(n){"object"==typeof n&&Object.freeze(n),await i("plugin:notification|notify",{options:"string"==typeof n?{title:n}:n})}(Object.assign(o,{title:n}))},window.Notification.requestPermission=async function(){return await i("plugin:notification|request_permission").then(i=>(o("prompt"===i||"prompt-with-rationale"===i?"default":i),i))},Object.defineProperty(window.Notification,"permission",{enumerable:!0,get:()=>t,set:i=>{if(!n)throw new Error("Readonly property");t=i}}),async function(){return"default"!==window.Notification.permission?await Promise.resolve("granted"===window.Notification.permission):!!__TEMPLATE_windows__||await i("plugin:notification|is_permission_granted")}().then(function(i){o(null===i?"default":i?"granted":"denied")})}()}();"#;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("{0}")]
    Notify(String),
}

impl Serialize for Error {
    fn serialize<S>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

pub type Result<T> = std::result::Result<T, Error>;

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationData {
    pub title: Option<String>,
    pub body: Option<String>,
    pub icon: Option<String>,
    pub sound: Option<String>,
}

struct NotificationRequest {
    #[cfg(all(unix, not(target_os = "macos")))]
    app_name: String,
    title: String,
    body: Option<String>,
    icon: Option<String>,
    sound: Option<String>,
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    identifier: String,
}

#[cfg(all(unix, not(target_os = "macos")))]
mod platform {
    use std::collections::HashMap;
    use std::sync::OnceLock;

    use tauri::async_runtime::Mutex as AsyncMutex;
    use zbus::Variant;

    use super::NotificationRequest;

    // QNBS-v3: GNOME Shell dismisses notifications when the sending D-Bus connection closes; serialize creation and retain one shared zbus 6.9+ session connection across sends.
    static SHARED_BUS: OnceLock<AsyncMutex<Option<zbus::Connection>>> = OnceLock::new();

    fn shared_bus() -> &'static AsyncMutex<Option<zbus::Connection>> {
        SHARED_BUS.get_or_init(|| AsyncMutex::new(None))
    }

    pub(crate) fn show(req: NotificationRequest) {
        tauri::async_runtime::spawn(async move {
            if let Err(err) = send_xdg(&req).await {
                log::warn!("desktop notification failed: {err}");
            }
        });
    }

    async fn get_connection() -> zbus::Result<zbus::Connection> {
        let mut guard = shared_bus().lock().await;
        if let Some(conn) = guard.as_ref() {
            return Ok(conn.clone());
        }
        let conn = zbus::Connection::session().await?;
        *guard = Some(conn.clone());
        Ok(conn)
    }

    async fn send_xdg(req: &NotificationRequest) -> zbus::Result<()> {
        let mut hints: HashMap<&str, Variant<'_>> = HashMap::new();
        if let Some(ref sound_name) = req.sound {
            hints.insert("sound-name", Variant::from(sound_name.as_str()));
        }
        let body_str = req.body.as_deref().unwrap_or("");
        let icon_str = req.icon.as_deref().unwrap_or("");
        let actions: [&str; 0] = [];
        let conn = get_connection().await?;
        let res = conn
            .call_method(
                Some("org.freedesktop.Notifications"),
                "/org/freedesktop/Notifications",
                Some("org.freedesktop.Notifications"),
                "Notify",
                &(
                    req.app_name.as_str(),
                    0u32,
                    icon_str,
                    req.title.as_str(),
                    body_str,
                    &actions,
                    &hints,
                    -1i32,
                ),
            )
            .await;
        if res.is_err() {
            let mut guard = shared_bus().lock().await;
            if guard
                .as_ref()
                .is_some_and(|cached| cached.unique_name() == conn.unique_name())
            {
                *guard = None;
            }
        }
        res.map(|_| ())
    }
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
mod platform {
    use super::NotificationRequest;

    #[cfg(target_os = "macos")]
    fn init_macos_identity(identifier: &str) {
        use std::sync::Once;
        static INIT: Once = Once::new();
        INIT.call_once(|| {
            // QNBS-v3: match upstream tauri-plugin-notification — use bundle ID for packaged .app builds and Terminal for dev builds so notifications never fall back to Finder.
            let is_bundled = std::env::current_exe()
                .ok()
                .map(|p| p.to_string_lossy().contains(".app/Contents/MacOS/"))
                .unwrap_or(false);
            let target_id = if is_bundled {
                identifier
            } else {
                "com.apple.Terminal"
            };
            let _ = notify_rust::set_application(target_id);
        });
    }

    #[cfg(target_os = "windows")]
    fn should_set_windows_app_id() -> bool {
        // QNBS-v3: match upstream tauri-plugin-notification — uninstalled dev binaries under target/debug or target/release use notify-rust's PowerShell fallback.
        std::env::current_exe()
            .ok()
            .map(|p| {
                let s = p.to_string_lossy().to_ascii_lowercase();
                !(s.contains("\\target\\debug\\")
                    || s.contains("\\target\\release\\")
                    || s.contains("/target/debug/")
                    || s.contains("/target/release/"))
            })
            .unwrap_or(true)
    }

    pub(crate) fn show(req: NotificationRequest) {
        std::thread::spawn(move || {
            #[cfg(target_os = "macos")]
            init_macos_identity(&req.identifier);

            let mut notification = notify_rust::Notification::new();
            notification.summary(&req.title);
            if let Some(body) = req.body {
                notification.body(&body);
            }
            if let Some(icon) = req.icon {
                notification.icon(&icon);
            }
            if let Some(sound) = req.sound {
                notification.sound_name(&sound);
            }
            #[cfg(target_os = "windows")]
            if should_set_windows_app_id() {
                notification.app_id(&req.identifier);
            }

            if let Err(err) = notification.show() {
                log::warn!("desktop notification failed: {err}");
            }
        });
    }
}

#[command]
async fn is_permission_granted<R: Runtime>(_app: AppHandle<R>) -> Result<Option<bool>> {
    Ok(Some(true))
}

#[command]
async fn request_permission<R: Runtime>(_app: AppHandle<R>) -> Result<PermissionState> {
    Ok(PermissionState::Granted)
}

#[command]
async fn notify<R: Runtime>(app: AppHandle<R>, options: NotificationData) -> Result<()> {
    let title = options
        .title
        .or_else(|| app.config().product_name.clone())
        .unwrap_or_default();
    platform::show(NotificationRequest {
        #[cfg(all(unix, not(target_os = "macos")))]
        app_name: app
            .config()
            .product_name
            .clone()
            .unwrap_or_else(|| app.config().identifier.clone()),
        title,
        body: options.body,
        icon: options.icon,
        sound: options.sound,
        #[cfg(any(target_os = "macos", target_os = "windows"))]
        identifier: app.config().identifier.clone(),
    });
    Ok(())
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    let script = INIT_SCRIPT.replace(
        "__TEMPLATE_windows__",
        if cfg!(windows) { "true" } else { "false" },
    );
    plugin::Builder::new("notification")
        .js_init_script(script)
        .invoke_handler(tauri::generate_handler![
            notify,
            request_permission,
            is_permission_granted,
        ])
        .build()
}

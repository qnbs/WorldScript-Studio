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
    let body = options.body;
    let icon = options.icon;
    let sound = options.sound;
    let identifier = app.config().identifier.clone();

    std::thread::spawn(move || {
        let mut notification = notify_rust::Notification::new();
        notification.summary(&title);
        if let Some(body) = body {
            notification.body(&body);
        }
        if let Some(icon) = icon {
            notification.icon(&icon);
        }
        if let Some(sound) = sound {
            notification.sound_name(&sound);
        }
        #[cfg(target_os = "windows")]
        notification.app_id(&identifier);
        #[cfg(not(target_os = "windows"))]
        let _ = identifier;

        if let Err(err) = notification.show() {
            log::warn!("desktop notification failed: {err}");
        }
    });

    Ok(())
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    plugin::Builder::new("notification")
        .invoke_handler(tauri::generate_handler![
            notify,
            request_permission,
            is_permission_granted,
        ])
        .build()
}

//! Recovery when WebKitGTK ends the web process (#332).
//!
//! WebKit ends that process when it crashes or uses too much memory. The window then keeps
//! showing its last picture and reacts to nothing, which looks like a frozen app. The first time, the page is loaded again from the last stored
//! state. If it happens again soon, only the message appears, and the user decides whether to try again.
//! macOS and Windows are not covered here.

use std::cell::Cell;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager, Runtime, WebviewWindow};
use tauri_plugin_dialog::{
    DialogExt, MessageDialogBuilder, MessageDialogButtons, MessageDialogKind,
};
use webkit2gtk::{WebProcessTerminationReason, WebViewExt};

use crate::commands::app_data_instance::AppDataInstance;

/// Two losses within this time count as "again soon". The memory growth in #332 took minutes.
const SOON: Duration = Duration::from_secs(10 * 60);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Response {
    Reload,
    AskFirst,
}

fn respond(previous: Option<Instant>, now: Instant) -> Response {
    match previous {
        Some(previous) if now.saturating_duration_since(previous) < SOON => Response::AskFirst,
        _ => Response::Reload,
    }
}

struct Texts {
    title: &'static str,
    crashed: &'static str,
    out_of_memory: &'static str,
    reloaded: &'static str,
    again: &'static str,
    restart: &'static str,
    reload: &'static str,
    not_now: &'static str,
}

const ENGLISH: Texts = Texts {
    title: "The window was interrupted",
    crashed: "The part of WorldScript Studio that shows the window stopped unexpectedly.",
    out_of_memory: "The part of WorldScript Studio that shows the window used too much memory and was stopped.",
    reloaded: "It is being loaded again with your last saved text. Changes from the last few seconds may be missing.",
    again: "This happened twice in a short time, so it is not loaded again by itself. Until you load it again or restart the app, the window does not respond. Your last saved text is kept.",
    restart: "It could not be loaded again. Please close the app and start it again. Your last saved text is kept.",
    reload: "Load again",
    not_now: "Not now",
};

const GERMAN: Texts = Texts {
    title: "Das Fenster wurde unterbrochen",
    crashed: "Der Teil von WorldScript Studio, der das Fenster anzeigt, wurde unerwartet beendet.",
    out_of_memory: "Der Teil von WorldScript Studio, der das Fenster anzeigt, brauchte zu viel Speicher und wurde beendet.",
    reloaded: "Er wird mit deinem zuletzt gespeicherten Text neu geladen. Änderungen der letzten Sekunden können fehlen.",
    again: "Das ist zweimal kurz hintereinander passiert, deshalb wird nicht von selbst neu geladen. Bis du neu lädst oder die App neu startest, reagiert das Fenster nicht. Dein zuletzt gespeicherter Text bleibt erhalten.",
    restart: "Das Neuladen hat nicht geklappt. Bitte schließe die App und starte sie neu. Dein zuletzt gespeicherter Text bleibt erhalten.",
    reload: "Neu laden",
    not_now: "Nicht jetzt",
};

/// The page that knows the app language is gone, so the system language has to do.
fn texts_for(language: Option<&str>) -> &'static Texts {
    match language {
        Some(language) if language.starts_with("de") => &GERMAN,
        _ => &ENGLISH,
    }
}

fn system_language() -> Option<String> {
    ["LC_ALL", "LC_MESSAGES", "LANG"]
        .iter()
        .find_map(|name| std::env::var(name).ok().filter(|value| !value.is_empty()))
}

fn system_texts() -> &'static Texts {
    texts_for(system_language().as_deref())
}

/// Returns false when the page cannot be loaded again, so the user is not promised something that never happens.
fn load_again<R: Runtime>(app: &AppHandle<R>, label: &str) -> bool {
    // The lost page may have left a project lock behind that would block every later save.
    app.state::<AppDataInstance>().page_lost();
    let result = match app.get_webview_window(label) {
        Some(window) => window.reload().map_err(|error| error.to_string()),
        None => Err("the window is gone".to_string()),
    };
    if let Err(error) = &result {
        eprintln!("[webview] loading the page again failed: {error}");
    }
    result.is_ok()
}

fn warning<R: Runtime>(app: &AppHandle<R>, text: String) -> MessageDialogBuilder<R> {
    let title = system_texts().title;
    app.dialog()
        .message(text)
        .title(title)
        .kind(MessageDialogKind::Warning)
}

fn ask_to_load_again<R: Runtime>(app: &AppHandle<R>, label: &str, what: &str) {
    let texts = system_texts();
    let message = warning(app, format!("{what}\n\n{}", texts.again));
    let (app, label) = (app.clone(), label.to_string());
    message
        .buttons(MessageDialogButtons::OkCancelCustom(
            texts.reload.to_string(),
            texts.not_now.to_string(),
        ))
        .show(move |confirmed| {
            if confirmed && !load_again(&app, &label) {
                warning(&app, texts.restart.to_string()).show(|_| ());
            }
        });
}

/// Starts to watch the web process of `window`.
pub fn watch<R: Runtime>(window: &WebviewWindow<R>) -> tauri::Result<()> {
    let app = window.app_handle().clone();
    let label = window.label().to_string();
    window.with_webview(move |webview| {
        let previous = Cell::new(None);
        webview
            .inner()
            .connect_web_process_terminated(move |_, reason| {
                // Release builds have no log file; stderr reaches the journal or the terminal.
                eprintln!("[webview] the web process ended: {reason:?}");
                if reason == WebProcessTerminationReason::TerminatedByApi {
                    return;
                }
                let now = Instant::now();
                let response = respond(previous.replace(Some(now)), now);
                let texts = system_texts();
                let what = match reason {
                    WebProcessTerminationReason::ExceededMemoryLimit => texts.out_of_memory,
                    _ => texts.crashed,
                };
                if response == Response::AskFirst {
                    ask_to_load_again(&app, &label, what);
                    return;
                }
                let next = if load_again(&app, &label) {
                    texts.reloaded
                } else {
                    texts.restart
                };
                warning(&app, format!("{what}\n\n{next}")).show(|_| ());
            });
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_first_loss_loads_the_page_again() {
        assert_eq!(respond(None, Instant::now()), Response::Reload);
    }

    #[test]
    fn a_second_loss_soon_after_asks_first_so_there_is_no_endless_loop() {
        let first = Instant::now();
        assert_eq!(respond(Some(first), first), Response::AskFirst);
        assert_eq!(
            respond(Some(first), first + SOON - Duration::from_secs(1)),
            Response::AskFirst
        );
    }

    #[test]
    fn a_loss_much_later_counts_as_the_first_one() {
        let first = Instant::now();
        assert_eq!(respond(Some(first), first + SOON), Response::Reload);
    }

    #[test]
    fn german_systems_get_the_german_text_and_all_others_english() {
        assert_eq!(texts_for(Some("de_DE.UTF-8")).reload, GERMAN.reload);
        for language in [Some("en_US.UTF-8"), Some("fr_FR"), Some("C"), None] {
            assert_eq!(texts_for(language).reload, ENGLISH.reload);
        }
    }
}

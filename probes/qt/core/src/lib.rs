//! The probe's only way into the Rust core. Throwaway code, see ../README.md.

use std::panic::catch_unwind;
use worldscript_project::{migrate_to_latest, parse_envelope, validate};

const TEXT_BYTES: usize = 256;

/// Matches `ProbeSummary` in `../core.h`. The caller owns the memory; nothing is allocated across the border.
#[repr(C)]
pub struct ProbeSummary {
    pub ok: bool,
    pub schema_version: u32,
    pub chapters: u32,
    pub words: u64,
    /// The project title, or the reason for the refusal. UTF-8, always ends with a zero byte.
    pub text: [u8; TEXT_BYTES],
}

/// Cuts at a character border and leaves room for the closing zero byte.
fn text_field(text: &str) -> [u8; TEXT_BYTES] {
    let mut end = text.len().min(TEXT_BYTES - 1);
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    let mut bytes = [0; TEXT_BYTES];
    bytes[..end].copy_from_slice(&text.as_bytes()[..end]);
    bytes
}

fn refused(reason: impl ToString) -> ProbeSummary {
    ProbeSummary {
        ok: false,
        schema_version: 0,
        chapters: 0,
        words: 0,
        text: text_field(&reason.to_string()),
    }
}

pub fn read_project(bytes: &[u8]) -> ProbeSummary {
    let text = match std::str::from_utf8(bytes) {
        Ok(text) => text,
        Err(error) => return refused(error),
    };
    let envelope = match parse_envelope(text) {
        Ok(envelope) => envelope,
        Err(error) => return refused(error),
    };
    let envelope = match migrate_to_latest(envelope) {
        Ok(envelope) => envelope,
        Err(error) => return refused(error),
    };
    if let Err(error) = validate(&envelope.project) {
        return refused(error);
    }
    let sections = &envelope.project.manuscript;
    let words: usize = sections
        .iter()
        .map(|s| s.content.split_whitespace().count())
        .sum();
    ProbeSummary {
        ok: true,
        schema_version: envelope.schema_version,
        chapters: u32::try_from(sections.len()).unwrap_or(u32::MAX),
        words: words as u64,
        text: text_field(&envelope.project.title),
    }
}

/// Reads a project file with the Rust core. Returns false only when a pointer is null; every other problem is in `out`.
///
/// # Safety
/// `data` must be readable for `len` bytes and `out` must be writable. Both are used only during the call.
#[no_mangle]
pub unsafe extern "C" fn probe_read_project(
    data: *const u8,
    len: usize,
    out: *mut ProbeSummary,
) -> bool {
    if data.is_null() || out.is_null() {
        return false;
    }
    let bytes = std::slice::from_raw_parts(data, len);
    // A panic must not cross into C++.
    let result = catch_unwind(|| read_project(bytes))
        .unwrap_or_else(|_| refused("the Rust core stopped unexpectedly"));
    out.write(result);
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(result: &ProbeSummary) -> &str {
        let end = result.text.iter().position(|b| *b == 0).expect("zero byte");
        std::str::from_utf8(&result.text[..end]).expect("UTF-8")
    }

    #[test]
    fn reads_and_migrates_a_project() {
        let result = read_project(include_bytes!("../../fixtures/novel.json"));
        assert!(result.ok);
        assert_eq!(
            (result.schema_version, result.chapters, result.words),
            (2, 3, 20)
        );
        assert_eq!(text(&result), "Das Haus am Siel – Größe & Straße");
    }

    #[test]
    fn refuses_a_damaged_file() {
        let result = read_project(include_bytes!("../../fixtures/damaged.txt"));
        assert!(!result.ok);
        assert!(text(&result).starts_with("invalid project file"));
    }

    #[test]
    fn never_cuts_a_character_in_half() {
        let result = refused("ä🌊".repeat(100));
        assert!(text(&result).starts_with("ä🌊"));
    }

    #[test]
    fn refuses_null_pointers() {
        assert!(!unsafe { probe_read_project(std::ptr::null(), 0, std::ptr::null_mut()) });
    }
}

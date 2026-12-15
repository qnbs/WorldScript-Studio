# Bulk Locale Translation Guide

> Infrastructure for translating WorldScript Studio's i18n keys to Beta languages at scale.

## Status

Per-locale coverage is generated, not hand-maintained: run `pnpm run i18n:status` (writes
[`docs/i18n/TRANSLATION_STATUS.md`](i18n/TRANSLATION_STATUS.md)) or `pnpm run i18n:report`.
The June 2026 table that used to live here is superseded by that report.

---

## Provider and credentials

The script uses **Azure AI Translator** (Text Translation v3). Use a Translator resource on the
free **F0** tier (2,000,000 characters per month): the script talks to whatever resource the key
belongs to and cannot see its pricing tier, so choosing F0 when the resource is created is what keeps
runs free. Its own limits (`--max-chars`, `--monthly-limit`) cap usage, not cost. There is no fallback
provider: without credentials the run stops before sending anything, and the key is only sent over
HTTPS.
The unofficial `translate.googleapis.com` endpoint used before #1377 is no longer called.

Credentials are read from the environment only — never from command-line arguments:

| Variable                    | Value                                                             |
| --------------------------- | ----------------------------------------------------------------- |
| `AZURE_TRANSLATOR_KEY`      | resource key (secret)                                             |
| `AZURE_TRANSLATOR_REGION`   | resource region, `global` for a global resource                   |
| `AZURE_TRANSLATOR_ENDPOINT` | optional, default `https://api.cognitive.microsofttranslator.com` |

The endpoint must be an HTTPS base URL without the final `/translate` operation, which the
script appends. The global default needs no path. For a resource behind a private endpoint, use
the resource's custom domain including the v3 base path, for example
`https://<resource>.cognitiveservices.azure.com/translator/text/v3.0`. Redirects are refused, so
the key is sent only to the configured host.

Keep them in a private file outside the repository (mode `600`) and load it only into the
translator process, so the key never lands in shell history or the repository:

```bash
( set -a; . ~/.config/worldscript/azure-translator.env; set +a
  exec node scripts/bulk-translate-locales.mjs --lang=vi --files=tags )
```

Only public English UI strings from `locales/en/` are sent — never manuscripts, user data,
logs or credentials.

---

## Quick Start

```bash
# Estimate first: no requests, no writes
node scripts/bulk-translate-locales.mjs --lang=vi --all --dry-run

# Translate selected modules with a per-run character cap
node scripts/bulk-translate-locales.mjs --lang=vi --files=tags,tour --max-chars=20000
```

| Option                  | Default   | Meaning                                                                          |
| ----------------------- | --------- | -------------------------------------------------------------------------------- |
| `--lang=a,b`            | —         | target locales (hand-translated locales are refused)                             |
| `--files=a,b` / `--all` | —         | modules, one of the two; `--all` skips `help` and, for a staged locale, `common` |
| `--dry-run`             | off       | print the characters each module would send                                      |
| `--max-chars=N`         | 50,000    | per-run character cap                                                            |
| `--monthly-limit=N`     | 1,800,000 | cap on the monthly ledger (90 % of F0)                                           |
| `--delay=ms`            | 200       | pause before every request (at most 2,147,483,647)                               |

`--all` never writes `common.json` for a locale folder that has none yet, so a run cannot
activate a staged locale ([ADDING_A_NEW_LANGUAGE.md](i18n/ADDING_A_NEW_LANGUAGE.md)).

---

## How a run works

| Step                     | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Plan**                 | A key is sent when it is missing, still English, or was machine-translated from an English source that has since changed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **Curated values**       | An existing translation without a checkpoint record (hand-written or reviewed) is never overwritten. When its English source changes it is reported as needing review.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **Glossary, memory**     | Exact matches in `locales/translation-glossary.json` and strings already translated in this run are used without a request. Duplicate source strings are sent once.                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Batches**              | Up to 50 strings / 5,000 characters per request, counted on the text as sent (with placeholder protection). A single string longer than that fails before anything is charged. `{{placeholders}}` are marked `translate="no"`.                                                                                                                                                                                                                                                                                                                                                                                         |
| **Validation**           | A result is rejected when it is empty, loses or changes a placeholder, or keeps protection markup. Rejected keys keep their previous value and are retried next run. A typographic ellipsis and label punctuation are normalised.                                                                                                                                                                                                                                                                                                                                                                                      |
| **Checkpoint**           | `.translation-progress-<lang>-<module>.json` (git-ignored) records each accepted key with fingerprints of its English source and of the value written. After every batch: the checkpoint (also naming the value being replaced), the locale file, then the checkpoint again as commit marker, each written atomically, in English key order. A value still equal to the replaced one means the write never happened and is retried; any other change after a write is a human edit, adopted as curated on the next run and never overwritten. Old `{ "done": [...] }` checkpoints are read; their keys are re-checked. |
| **Budget**               | Characters are charged right before each request is sent (after the pause), retries included, against the per-run cap and against the month of sending in the ledger `~/.local/state/worldscript-studio/translator-usage.json`. The run stops before exceeding either; a damaged ledger, or a charge that cannot be recorded, stops the run before anything is sent.                                                                                                                                                                                                                                                   |
| **Editing during a run** | Do not edit a locale's files while a run for that locale is active. Before every write the run checks that the locale file is still exactly what it last read or wrote; if not, it stops without writing (`conflict`), and the next run adopts the edit as a human edit. The check cannot close the short window between that read and the replacing rename, so an edit saved in that instant can still be lost.                                                                                                                                                                                                       |
| **One run at a time**    | A translating run holds `~/.local/state/worldscript-studio/translator.lock`; a second run by the same user account is refused. Lock and ledger live in the user's home directory: people who share a checkout or an Azure resource must coordinate runs and the monthly budget themselves. After a crash, remove the lock by hand once no run is active.                                                                                                                                                                                                                                                               |
| **Errors**               | Rate limits (`429`), timeouts (`408`) and server errors are retried up to 4 times with backoff, honouring `Retry-After` up to 2 minutes; a longer requested wait stops the whole run, also on the last attempt. Each request has a 30-second deadline. Quota exhaustion (`403001`), authentication errors, redirects, the budget and a failed usage record also stop the run. Error output names the HTTP status and Azure's numeric code only, never the provider's message text.                                                                                                                                     |
| **Exit code**            | `0` all requested keys done, `1` some keys failed, were not attempted, or are curated values whose English changed (need review), `2` stopped (quota, auth, throttled, budget, conflict) or invalid invocation.                                                                                                                                                                                                                                                                                                                                                                                                        |

---

## Translation Quality

### What works well with machine translation

- Short UI labels: "Save", "Cancel", "Loading…"
- Navigation items: "Dashboard", "Settings", "Export"
- Status messages: "Saving…", "All changes saved"
- Empty states and descriptions

### What needs manual review

- **ProForge loading messages** — creative/prose-like text ("Reading your draft carefully…")
- **Help articles** — long-form HTML content with cultural context
- **Error messages** — technical accuracy matters
- **Palette commands** — slash-command syntax should stay in English
- **Demo content** — story prose should feel natural in the target language

### Glossary overrides

Add fixed translations to `locales/translation-glossary.json`:

```json
{
  "ja": {
    "WorldScript Studio": "WorldScript Studio",
    "Manuscript": "原稿",
    "Plot Board": "プロットボード"
  }
}
```

The script checks the glossary **before** making an API call. Glossary entries take precedence.

---

## Other providers

DeepL, the official Google Cloud Translation API or a local LibreTranslate could be added as
further adapters implementing `translateBatch(texts, targetLang)` (see
`scripts/i18n-translate-core.mjs`). None is wired in; each needs an explicit maintainer
decision first.

---

## Post-Translation Checklist

After running the bulk script:

1. **Validate parity:**

   ```bash
   pnpm run i18n:check
   ```

2. **Rebuild bundles:**

   ```bash
   pnpm run build-i18n
   ```

3. **Placeholders:** the translator rejects its own results when a placeholder changed, and
   `tests/unit/i18nPlaceholders.test.ts` (CI) checks every active locale's bundle against English.
   `pnpm run i18n:check` checks key parity, not placeholders, so a hand edit that breaks
   `{{name}}` is caught by that test, not by the parity check.

4. **Spot-check critical UI:**
   - Switch to the Beta language in the app
   - Check Welcome Portal, Sidebar, Dashboard, Settings
   - Look for truncated text or awkward phrasing

5. **Refresh the status report:** `pnpm run i18n:status`.

---

## Community Contribution

Native speaker review is the final quality gate. If you speak Japanese, Chinese, Portuguese, or Greek:

1. Check `locales/{ja,zh,pt,el}/` for awkward or incorrect translations
2. Focus on `common.json` and `portal.json` (highest visibility)
3. Open a PR with your improvements

See `.github/ISSUE_TEMPLATE/translation_pr.yml` for the translation PR template.

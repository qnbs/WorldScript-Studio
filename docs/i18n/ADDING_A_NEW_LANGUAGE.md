# Adding a New Language — Playbook

> Repeatable, high-confidence process for adding a UI locale to WorldScript Studio. Since the SSOT
> registry landed (`i18n/locales.ts`), adding a language is **one registry entry + content + fonts**
> — the locale list is no longer hand-maintained across eight files. Target: hours, not days.

## 0. Prerequisites

- Decide the **BCP-47 code** (ISO 639-1 where one exists: `ru`, `ko`, `nl`…). Region/script variants
  (`pt-BR`, `zh-Hant`) need the deferred BCP-47 architecture change — not covered here.
- Know the **script** (`latin`/`cyrillic`/`greek`/`cjk`/`arabic`/`hebrew`) and **direction**.
- Network access for the machine-translation step.

## 1. Register the locale (the only metadata edit)

Add one entry to `LOCALES` in **`i18n/locales.ts`** — code, `nativeName` (endonym), `englishName`,
`flag` emoji, `dir`, `status: 'beta'`, `script`, `helpFallback: true`. Everything downstream
(`Language` union, `RTL_LOCALES`, `SUPPORTED_LOCALES`, `LanguageSelector`, the parity/bundle/translate
scripts, the placeholder + registry tests) derives from this automatically.

If the script is **new** (first Cyrillic/Hangul/etc.):

- Extend `LocaleDescriptor['script']` in `i18n/locales.ts` and the `--font-ui-*` mapping.
- Add the Noto family to the Google Fonts `<link>` in `index.html` and a `:lang(<code>)` rule in
  `index.css` binding `--font-ui` to the right stack (see the CJK/Greek block).
- RTL scripts: the `[dir="rtl"]` swap in `index.css` already covers any new Arabic/Hebrew-script locale.

## 2. Scaffold content

```bash
cp -r locales/en locales/<code>          # 21 module JSONs, English placeholders
```

Add the localized exonym `portal.language.names.<code>` to **every** locale's `portal.json`
(`node scripts/check-i18n-keys.mjs --fix` backfills English; translate the ~17 exonyms by hand).
Add a cold-start entry in `services/i18nBootstrap.ts` and the TTS locale in `components/AiScratchpad.tsx`.

### Staged delivery when a locale exceeds one PR

A complete locale (21 modules, about 3,000 lines) is larger than one PR may be
(`scripts/check-pr-size.mjs`). Land it in slices without ever shipping a partial language:

1. Commit translated modules to `locales/<code>/` **without `common.json`**. Such a folder is
   _staged_: `getLocales()` in `scripts/i18n-locales.mjs` ignores it, so the build, the parity
   check, the quality report, the translator, the registry test and the README/doc locale counts
   do not see it, and no bundle is generated.
2. `pnpm run i18n:check` validates staged folders per module (`scripts/i18n-staged-locales.mjs`):
   only English module files, exactly that module's keys, a non-empty string wherever English has
   one, and the same `{{placeholder}}` multiset as English. Any other file fails the check.
3. Activate in one final PR: `common.json`, the remaining modules, the registry entry, cold-start
   and TTS mappings, the generated bundle and README/status updates together.

## 3. Translate (machine-translation pass)

A staged locale can be machine-translated before it is active: `scripts/bulk-translate-locales.mjs`
accepts any locale code that is not hand-translated (`HAND_TRANSLATED` in
`scripts/i18n-locales.mjs`), whether or not the folder has a `common.json`. `getMtLocales()` lists
only active locales and is not what gates a run. For a staged folder, `--all` leaves out
`common.json` (and `help.json`), so a run cannot activate the locale by accident. Credentials,
limits and the checkpoint are described in [`docs/BULK-TRANSLATION.md`](../BULK-TRANSLATION.md).

Seed a glossary block for `<code>` in `locales/translation-glossary.json` first (brand terms
verbatim: _WorldScript Studio_, _Co-Pilot_, _ProForge_; domain terms: _Manuscript_, _Plot Board_,
_Synopsis_…), then:

```bash
node scripts/bulk-translate-locales.mjs --lang=<code> --all --dry-run   # characters a run would send
node scripts/bulk-translate-locales.mjs --lang=<code> --all             # resumable; rerun after a stop
```

`help.json` stays English fallback by design (`helpFallback: true`) — it is excluded from `--all`.

## 4. Gate locally (sequential — low-end hardware)

```bash
node scripts/check-suppressions.mjs        # OK
pnpm run lint
pnpm run typecheck
pnpm run i18n:check                         # parity + bundle rebuild
pnpm run i18n:report                        # coverage / placeholder / length / glossary per locale
pnpm exec vitest run tests/unit/i18nPlaceholders.test.ts tests/unit/i18n/localesRegistry.test.ts
```

The registry-integrity test (`tests/unit/i18n/localesRegistry.test.ts`) fails if the registry and the
`locales/` folders disagree — your new entry + folder must both exist.

## 5. Smoke + ship

- Run the app, switch to `<code>`: bundle loads, `<html lang>`/`<dir>` correct, glyphs render (no
  tofu), no console errors, selector shows flag + exonym + Beta badge.
- Update the README language list (Beta tag). Counts auto-sync via `scripts/sync-readme-metrics.mjs`.
- Open a focused, coherent PR and run the active review loops to quiescence (CodeAnt and
  DeepSource when DeepSource is enabled), then use the normal protected squash-merge path. Any
  protection bypass requires fresh, incident-specific maintainer authorization. See
  [`docs/CODEANT-REVIEW-LOOP.md`](../CODEANT-REVIEW-LOOP.md).

## 6. Elevate quality (later)

New locales land as **Beta**. Raising them toward Production is the
[Beta-to-Production playbook](./BETA_TO_PRODUCTION_PLAYBOOK.md) (glossary expansion, help strategy,
status tier) — run it once the English source is stable.

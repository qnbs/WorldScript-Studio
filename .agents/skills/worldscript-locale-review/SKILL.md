---

name: worldscript-locale-review
description: Review, correct and qualify WorldScript Studio translations across all locale trees, including reviewer nitpicks on locale strings, catch-up or bulk translation output, terminology and plural or count wording. Use when editing locales/LANG/*.json, handling translation findings on a PR, running the Azure Translator pipeline, or deciding whether a locale is ready. Not for adding UI keys in source code alone.
license: MIT
---

# Locale review and correction

The authoritative guides are `docs/TRANSLATION-GUIDE.md` (placeholders, tone, glossary, RTL, native-review checklist) and `docs/BULK-TRANSLATION.md` (Azure pipeline). This skill is the correction loop around them.

## Hard limits

- **Machine translation:** only Azure AI Translator on the free F0 resource, through `scripts/i18n-translate-azure.mjs`. Estimate first, cap characters per run, and send public UI source text only.
- **Never** fall back to another provider, the unofficial Google endpoint, or a paid SKU.
- **Credentials** come from a private mode-600 file loaded into the translator process only. Never pass them as arguments, logs, history or repository content.
- **Placeholders** (`{{name}}`, HTML tags, ICU fragments) must survive byte-identical. `check-i18n-keys` and the quality report are gates, not suggestions.

## Fixing a translation finding

1. **Confirm against the source.** Read the English key and the German one, which is maintained by hand. Many findings are real, but some misread the source.
2. **Check the term in the locale itself.** Search the same locale tree for how the app already says it, for example `grep -oh '"[^"]*Redefinir[^"]*"' locales/pt/*.json`. Consistency inside one locale beats a dictionary choice. Tray, taskbar and notification area are a frequent case.
3. **Search siblings.** The same defect usually sits in:
   - the neighbouring keys of the same feature, for example `resetTitle` next to `resetDone`
   - the same key in sister locales translated in the same batch: pt with el, ja with zh, the Beta trees
4. **Counts:** `t()` fills in `{{count}}` but does not yet choose plural forms (GH #1399). Until that lands, write count-neutral wording ("Problemas encontrados: {{count}}") instead of a plural noun that is wrong for 1. Do not invent plural keys outside the convention in `docs/I18N-PLURALS.md`.
5. **Script and variant:**
   - Keep one variant per tree. pt currently mixes pt-PT and pt-BR; follow the dominant forms already in the tree.
   - Keep native script. A Latin transliteration in a non-Latin tree is a defect.
6. **Rebuild and check:**
   - `node scripts/build-i18n.mjs` regenerates `public/locales/<lang>/bundle.json`. Commit the bundle with the source files.
   - `node scripts/check-i18n-keys.mjs` must report every locale matching the English key count.
   - For readiness claims, also run `pnpm run i18n:quality`.
7. **Reply per finding** with the key, the old and new strings, and the sibling fixes. Defects outside the PR's locale scope go to one tracked issue, not into the PR.

## Readiness

- Coverage numbers come from `pnpm run i18n:status` (`docs/i18n/TRANSLATION_STATUS.md`), never from hand-written tables.
- Machine-translated locales stay Beta until a native-speaker review (GH #558). "Shipped" also requires hosted delivery: the locale appears in the deployed app and in the installed PWA after an update.
- RTL locales (ar, he, fa) need the RTL checklist in the translation guide, plus a visual check.

## Stop and escalate

- Anything that would send manuscript content, user data or secrets to a translation service.
- A request to switch provider, raise limits beyond F0, or batch-translate without an estimate.

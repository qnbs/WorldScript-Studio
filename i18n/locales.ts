// QNBS-v3: Single source of truth (SSOT) for locale metadata. Before this file, locale lists were
// duplicated across I18nContext, LanguageSelector, three build/check/translate scripts and the
// placeholder test. Everything now derives from LOCALES below; adding a language = one entry here
// (+ its content folder + fonts). The `.mjs` build/check/translate scripts derive their code/module
// lists from the filesystem (they cannot import this TS module), and a registry-integrity unit test
// asserts the two stay in sync.

/**
 * LanguageTool grammar-coverage tier for a locale (drives the optional in-editor grammar feature).
 * - `strong`  — large mature rule set + spell check (de/en/fr/es/pt/nl/pl/uk).
 * - `partial` — supported but limited: low rule count and/or no spell check (it/ru/ja/zh/el/ar/fa/sv/ro).
 * - `none`    — not supported by LanguageTool at all → the grammar feature is simply absent, honestly
 *               (tr/fi/hu/is/eu/he/ko). Verified against dev.languagetool.org/languages (2026-06-24).
 */
export type LanguageToolSupport = 'strong' | 'partial' | 'none';

/**
 * One locale's display + behaviour metadata.
 * - `nativeName` is the endonym (intentionally NOT localized so users always find their own language).
 * - `englishName` is the exonym used in docs/README; the in-UI exonym is `t('portal.language.names.<code>')`.
 * - `flag` is an emoji (non-translatable); Basque has no flag emoji → globe.
 * - `status` drives the Production / Near-Production / Beta tier surfaced in the UI + README.
 * - `helpFallback` = true when `help.json` long-form content still falls back to English.
 * - `languageToolSupport` = LanguageTool grammar tier (SSOT for the editor grammar feature's gating).
 * - `languageToolCode` = the LanguageTool API `language` parameter; present iff support !== 'none'.
 */
export interface LocaleDescriptor {
  readonly code: string;
  readonly nativeName: string;
  readonly englishName: string;
  readonly flag: string;
  readonly dir: 'ltr' | 'rtl';
  readonly status: 'production' | 'near-production' | 'beta';
  readonly script: 'latin' | 'arabic' | 'hebrew' | 'cjk' | 'greek' | 'cyrillic' | 'hangul';
  readonly helpFallback: boolean;
  readonly languageToolSupport: LanguageToolSupport;
  readonly languageToolCode?: string;
}

// QNBS-v3: `as const` keeps each `code` a string literal so `Language` stays an exhaustive union
// (a plain string[] / JSON import would widen to `string` and lose type safety on locale codes).
export const LOCALES = [
  // Production — full key parity + translated help.
  {
    code: 'de',
    nativeName: 'Deutsch',
    englishName: 'German',
    flag: '🇩🇪',
    dir: 'ltr',
    status: 'production',
    script: 'latin',
    helpFallback: false,
    languageToolSupport: 'strong',
    languageToolCode: 'de-DE',
  },
  {
    code: 'en',
    nativeName: 'English',
    englishName: 'English',
    flag: '🇺🇸',
    dir: 'ltr',
    status: 'production',
    script: 'latin',
    helpFallback: false,
    languageToolSupport: 'strong',
    languageToolCode: 'en-US',
  },
  {
    code: 'fr',
    nativeName: 'Français',
    englishName: 'French',
    flag: '🇫🇷',
    dir: 'ltr',
    status: 'production',
    script: 'latin',
    helpFallback: false,
    languageToolSupport: 'strong',
    languageToolCode: 'fr',
  },
  {
    code: 'es',
    nativeName: 'Español',
    englishName: 'Spanish',
    flag: '🇪🇸',
    dir: 'ltr',
    status: 'production',
    script: 'latin',
    helpFallback: false,
    languageToolSupport: 'strong',
    languageToolCode: 'es',
  },
  {
    code: 'it',
    nativeName: 'Italiano',
    englishName: 'Italian',
    flag: '🇮🇹',
    dir: 'ltr',
    status: 'production',
    script: 'latin',
    helpFallback: false,
    // QNBS-v3: Italian is supported but has a small rule set (~141 XML rules) → partial, not strong.
    languageToolSupport: 'partial',
    languageToolCode: 'it',
  },
  // RTL Beta (B-5).
  {
    code: 'ar',
    nativeName: 'العربية',
    englishName: 'Arabic',
    flag: '🇸🇦',
    dir: 'rtl',
    status: 'beta',
    script: 'arabic',
    helpFallback: true,
    languageToolSupport: 'partial',
    languageToolCode: 'ar',
  },
  {
    code: 'he',
    nativeName: 'עברית',
    englishName: 'Hebrew',
    flag: '🇮🇱',
    dir: 'rtl',
    status: 'beta',
    script: 'hebrew',
    helpFallback: true,
    // QNBS-v3: Hebrew is not in LanguageTool's supported languages → grammar feature absent.
    languageToolSupport: 'none',
  },
  // QNBS-v3: Near-Production (PR4) — ≥96% UI string coverage with 0 placeholder-integrity issues
  // (per `pnpm run i18n:report`); help.json still falls back to English (helpFallback: true), which is
  // the one gap keeping them out of full Production. Promoted from Beta on this data basis.
  {
    code: 'ja',
    nativeName: '日本語',
    englishName: 'Japanese',
    flag: '🇯🇵',
    dir: 'ltr',
    status: 'near-production',
    script: 'cjk',
    helpFallback: true,
    // QNBS-v3: Japanese has rules but no spell check → partial.
    languageToolSupport: 'partial',
    languageToolCode: 'ja-JP',
  },
  {
    code: 'zh',
    nativeName: '简体中文',
    englishName: 'Chinese (Simplified)',
    flag: '🇨🇳',
    dir: 'ltr',
    status: 'near-production',
    script: 'cjk',
    helpFallback: true,
    // QNBS-v3: Chinese has rules but no spell check → partial.
    languageToolSupport: 'partial',
    languageToolCode: 'zh-CN',
  },
  {
    code: 'pt',
    nativeName: 'Português',
    englishName: 'Portuguese',
    flag: '🇵🇹',
    dir: 'ltr',
    status: 'near-production',
    script: 'latin',
    helpFallback: true,
    languageToolSupport: 'strong',
    languageToolCode: 'pt-PT',
  },
  {
    code: 'el',
    nativeName: 'Ελληνικά',
    englishName: 'Greek',
    flag: '🇬🇷',
    dir: 'ltr',
    status: 'near-production',
    script: 'greek',
    helpFallback: true,
    // QNBS-v3: Greek is supported but has a very small rule set (~55) → partial.
    languageToolSupport: 'partial',
    languageToolCode: 'el-GR',
  },
  // Phase X Beta — Nordic / Uralic / Basque (LTR) + Persian (RTL, Arabic script).
  {
    code: 'fi',
    nativeName: 'Suomi',
    englishName: 'Finnish',
    flag: '🇫🇮',
    dir: 'ltr',
    status: 'beta',
    script: 'latin',
    helpFallback: true,
    // QNBS-v3: Finnish is not in LanguageTool's supported languages → grammar feature absent.
    languageToolSupport: 'none',
  },
  {
    code: 'sv',
    nativeName: 'Svenska',
    englishName: 'Swedish',
    flag: '🇸🇪',
    dir: 'ltr',
    status: 'beta',
    script: 'latin',
    helpFallback: true,
    // QNBS-v3: Swedish is spell-check + ~32 rules only → partial.
    languageToolSupport: 'partial',
    languageToolCode: 'sv',
  },
  {
    code: 'hu',
    nativeName: 'Magyar',
    englishName: 'Hungarian',
    flag: '🇭🇺',
    dir: 'ltr',
    status: 'beta',
    script: 'latin',
    helpFallback: true,
    // QNBS-v3: Hungarian is not in LanguageTool's supported languages → grammar feature absent.
    languageToolSupport: 'none',
  },
  {
    code: 'is',
    nativeName: 'Íslenska',
    englishName: 'Icelandic',
    flag: '🇮🇸',
    dir: 'ltr',
    status: 'beta',
    script: 'latin',
    helpFallback: true,
    // QNBS-v3: Icelandic is not in LanguageTool's supported languages → grammar feature absent.
    languageToolSupport: 'none',
  },
  // QNBS-v3: Basque has no Unicode flag emoji (ikurriña absent) → globe.
  {
    code: 'eu',
    nativeName: 'Euskara',
    englishName: 'Basque',
    flag: '🌐',
    dir: 'ltr',
    status: 'beta',
    script: 'latin',
    helpFallback: true,
    // QNBS-v3: Basque is not in LanguageTool's supported languages → grammar feature absent.
    languageToolSupport: 'none',
  },
  {
    code: 'fa',
    nativeName: 'فارسی',
    englishName: 'Persian',
    flag: '🇮🇷',
    dir: 'rtl',
    status: 'beta',
    script: 'arabic',
    helpFallback: true,
    // QNBS-v3: Persian has rules but no spell check → partial.
    languageToolSupport: 'partial',
    languageToolCode: 'fa',
  },
  // QNBS-v3: Tier-1 expansion (2026) — Russian (Cyrillic). Inter + Merriweather self-host the
  // Cyrillic subset via @fontsource, so no CDN/`:lang()` font wiring is needed.
  {
    code: 'ru',
    nativeName: 'Русский',
    englishName: 'Russian',
    flag: '🇷🇺',
    dir: 'ltr',
    status: 'beta',
    script: 'cyrillic',
    helpFallback: true,
    // QNBS-v3: Russian has ~892 rules + spell but no recent rule maintenance → partial (conservative).
    languageToolSupport: 'partial',
    languageToolCode: 'ru-RU',
  },
  // QNBS-v3: Tier-1 expansion (2026) — Korean (Hangul). Inter does NOT cover Hangul, so this needs
  // Noto Sans KR via the Google Fonts CDN (index.html) + a `:lang(ko)` font rule (index.css).
  {
    code: 'ko',
    nativeName: '한국어',
    englishName: 'Korean',
    flag: '🇰🇷',
    dir: 'ltr',
    status: 'beta',
    script: 'hangul',
    helpFallback: true,
    // QNBS-v3: Korean is not in LanguageTool's supported languages → grammar feature absent.
    languageToolSupport: 'none',
  },
  {
    code: 'vi',
    nativeName: 'Tiếng Việt',
    englishName: 'Vietnamese',
    flag: '🇻🇳',
    dir: 'ltr',
    status: 'beta',
    script: 'latin',
    helpFallback: true,
    // QNBS-v3: Vietnamese is not in LanguageTool's supported languages → grammar feature absent.
    languageToolSupport: 'none',
  },
] as const satisfies ReadonlyArray<LocaleDescriptor>;

/** Union of all supported locale codes — derived from LOCALES so it can never drift. */
export type Language = (typeof LOCALES)[number]['code'];
export type LocaleStatus = LocaleDescriptor['status'];
export type FontScript = LocaleDescriptor['script'];

/** Ordered list of all supported locale codes (Production first, then Beta). */
export const LOCALE_CODES: readonly Language[] = LOCALES.map((l) => l.code);

/** Languages whose natural writing direction is right-to-left. */
export const RTL_LOCALES: ReadonlySet<Language> = new Set(
  LOCALES.filter((l) => l.dir === 'rtl').map((l) => l.code),
);

// QNBS-v3: backward-compatible shape consumed by LanguageSelector/Settings (was hand-maintained in
// I18nContext). `isBeta` means the *beta* tier specifically — NOT merely "non-production" — so the
// near-production tier (ja/zh/pt/el) is distinguished from beta (the β badge shows for beta only).
export interface LanguageInfo {
  code: Language;
  nativeName: string;
  dir: 'ltr' | 'rtl';
  isBeta?: boolean;
  fontScript?: FontScript;
}

export const SUPPORTED_LOCALES: ReadonlyArray<LanguageInfo> = LOCALES.map((l) => ({
  code: l.code,
  nativeName: l.nativeName,
  dir: l.dir,
  fontScript: l.script,
  ...(l.status === 'beta' ? { isBeta: true as const } : {}),
}));

// QNBS-v3: keyed by `string` (not `Language`) so the runtime guard below can call `.has(value)` on a
// checked string without a `value as Language` assertion — the Map IS the source of truth for which
// strings are valid codes. getLocaleInfo still takes a typed Language (assignable to string).
const LOCALE_BY_CODE: ReadonlyMap<string, LocaleDescriptor> = new Map(
  LOCALES.map((l) => [l.code, l]),
);

/** Look up a locale's full descriptor; undefined for unknown codes. */
export const getLocaleInfo = (code: Language): LocaleDescriptor | undefined =>
  LOCALE_BY_CODE.get(code);

/** True when `value` is a supported locale code (runtime-safe guard for persisted/URL values). */
export const isLanguage = (value: unknown): value is Language =>
  typeof value === 'string' && LOCALE_BY_CODE.has(value);

/**
 * The LanguageTool API `language` code for a locale, or null when LanguageTool does not support it
 * (the grammar feature must be hidden/disabled for that locale). SSOT for the editor grammar layer.
 */
export const getLanguageToolCode = (code: Language): string | null =>
  LOCALE_BY_CODE.get(code)?.languageToolCode ?? null;

/** True when a locale has any (strong or partial) LanguageTool grammar coverage. */
export const hasLanguageToolSupport = (code: Language): boolean =>
  (LOCALE_BY_CODE.get(code)?.languageToolSupport ?? 'none') !== 'none';

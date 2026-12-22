// QNBS-v3 (#1475): speech recognition follows the app language; it used to fall back to German for most system languages.
import type { Language } from '../../i18n/locales';

const DEFAULT_TAGS: Record<Language, string> = {
  ar: 'ar-SA',
  de: 'de-DE',
  el: 'el-GR',
  en: 'en-US',
  es: 'es-ES',
  eu: 'eu-ES',
  fa: 'fa-IR',
  fi: 'fi-FI',
  fr: 'fr-FR',
  he: 'he-IL',
  hu: 'hu-HU',
  is: 'is-IS',
  it: 'it-IT',
  ja: 'ja-JP',
  ko: 'ko-KR',
  pt: 'pt-PT',
  ru: 'ru-RU',
  sv: 'sv-SE',
  vi: 'vi-VN',
  zh: 'zh-CN',
};

/** The BCP 47 tag for recognition: the app language, in the user's own regional variant when the browser names one. */
export function recognitionLanguage(
  appLanguage: string = document.documentElement.lang,
  preferred: readonly string[] = navigator.languages ?? [],
): string {
  const base = appLanguage.split('-')[0]?.toLowerCase() ?? '';
  const regional = preferred.find((tag) => tag.toLowerCase().startsWith(`${base}-`));
  if (base && regional) return regional;
  return Object.hasOwn(DEFAULT_TAGS, base) ? DEFAULT_TAGS[base as Language] : 'en-US';
}

import type { Language } from '../contexts/I18nContext';

/** Synchronous fallbacks for keys needed before async bundle.json loads (cold start). */
export const I18N_BOOTSTRAP: Record<Language, Record<string, string>> = {
  en: {
    'initialProject.title': 'My Untitled Story',
    'initialProject.logline': 'A journey of a thousand miles begins with a single step...',
    'initialProject.chapter1': 'Chapter 1',
  },
  de: {
    'initialProject.title': 'Meine unbenannte Geschichte',
    'initialProject.logline': 'Eine Reise von tausend Meilen beginnt mit einem einzigen Schritt...',
    'initialProject.chapter1': 'Kapitel 1',
  },
  fr: {
    'initialProject.title': 'Mon histoire sans titre',
    'initialProject.logline': 'Un voyage de mille lieues commence par un seul pas...',
    'initialProject.chapter1': 'Chapitre 1',
  },
  es: {
    'initialProject.title': 'Mi historia sin título',
    'initialProject.logline': 'Un viaje de mil millas comienza con un solo paso...',
    'initialProject.chapter1': 'Capítulo 1',
  },
  it: {
    'initialProject.title': 'La mia storia senza titolo',
    'initialProject.logline': 'Un viaggio di mille miglia inizia con un solo passo...',
    'initialProject.chapter1': 'Capitolo 1',
  },
  // QNBS-v3: RTL beta — cold-start values translated to match the ar/he bundles (no English flash on first paint).
  ar: {
    'initialProject.title': 'قصتي بلا عنوان',
    'initialProject.logline': 'رحلة الألف ميل تبدأ بخطوة واحدة...',
    'initialProject.chapter1': 'الفصل 1',
  },
  he: {
    'initialProject.title': 'הסיפור חסר הכותרת שלי',
    'initialProject.logline': 'מסע של אלף מילין מתחיל בצעד אחד...',
    'initialProject.chapter1': 'פרק 1',
  },
  // QNBS-v3: Phase 3 Beta — ja/zh/pt/el cold-start values (English placeholders until native review)
  ja: {
    'initialProject.title': '私の題名のない物語',
    'initialProject.logline': '千里の道も一歩から始まる…',
    'initialProject.chapter1': '第1章',
  },
  zh: {
    'initialProject.title': '我的无题故事',
    'initialProject.logline': '千里之行，始于足下……',
    'initialProject.chapter1': '第一章',
  },
  pt: {
    'initialProject.title': 'Minha história sem título',
    'initialProject.logline': 'Uma jornada de mil milhas começa com um único passo...',
    'initialProject.chapter1': 'Capítulo 1',
  },
  el: {
    'initialProject.title': 'Η ιστορία μου χωρίς τίτλο',
    'initialProject.logline': 'Ένα ταξίδι χιλίων μιλίων ξεκινά με ένα μόνο βήμα...',
    'initialProject.chapter1': 'Κεφάλαιο 1',
  },
  // QNBS-v3: Phase X Beta — fi/sv/hu/is/eu/fa cold-start values (native, no English flash on first paint).
  fi: {
    'initialProject.title': 'Nimetön tarinani',
    'initialProject.logline': 'Tuhannen mailin matka alkaa yhdellä askeleella...',
    'initialProject.chapter1': 'Luku 1',
  },
  sv: {
    'initialProject.title': 'Min namnlösa berättelse',
    'initialProject.logline': 'En resa på tusen mil börjar med ett enda steg...',
    'initialProject.chapter1': 'Kapitel 1',
  },
  hu: {
    'initialProject.title': 'Címtelen történetem',
    'initialProject.logline': 'Az ezer mérföldes utazás egyetlen lépéssel kezdődik...',
    'initialProject.chapter1': '1. fejezet',
  },
  is: {
    'initialProject.title': 'Saga mín án titils',
    'initialProject.logline': 'Þúsund mílna ferð hefst á einu skrefi...',
    'initialProject.chapter1': '1. kafli',
  },
  eu: {
    'initialProject.title': 'Nire istorio izengabea',
    'initialProject.logline': 'Mila miliako bidaia urrats bakar batekin hasten da...',
    'initialProject.chapter1': '1. kapitulua',
  },
  fa: {
    'initialProject.title': 'داستان بی‌عنوان من',
    'initialProject.logline': 'سفر هزار فرسنگی با یک گام آغاز می‌شود...',
    'initialProject.chapter1': 'فصل ۱',
  },
  // QNBS-v3: Tier-1 expansion (2026) — Russian cold-start fallbacks.
  ru: {
    'initialProject.title': 'Моя история без названия',
    'initialProject.logline': 'Путешествие в тысячу миль начинается с одного шага...',
    'initialProject.chapter1': 'Глава 1',
  },
  // QNBS-v3: Tier-1 expansion (2026) — Korean cold-start fallbacks.
  ko: {
    'initialProject.title': '나의 제목없는 이야기',
    'initialProject.logline': '천리길도 한걸음부터 시작된다...',
    'initialProject.chapter1': '제1장',
  },
  // QNBS-v3: Vietnamese cold-start fallbacks (Beta, staged delivery #1370).
  vi: {
    'initialProject.title': 'Câu chuyện chưa đặt tên của tôi',
    'initialProject.logline': 'Một hành trình ngàn dặm bắt đầu chỉ với một bước chân...',
    'initialProject.chapter1': 'Chương 1',
  },
};

const KNOWN_PERSISTED_KEYS = new Set([
  'initialProject.title',
  'initialProject.logline',
  'initialProject.chapter1',
]);

export function bootstrapTranslation(lang: Language, key: string): string | undefined {
  return I18N_BOOTSTRAP[lang]?.[key] ?? I18N_BOOTSTRAP.en[key];
}

/** One text as a project may already carry it, whatever language the app had back then. */
export function bootstrapTextsInEveryLanguage(key: string): string[] {
  return Object.values(I18N_BOOTSTRAP).flatMap((texts) => texts[key] ?? []);
}

/** True when value equals a known i18n key that was persisted before bundles loaded. */
export function isKnownPersistedTranslationKey(value: string): boolean {
  return KNOWN_PERSISTED_KEYS.has(value);
}

export function resolveTranslation(
  lang: Language,
  key: string,
  loaded: Record<string, unknown> | undefined,
  enLoaded: Record<string, unknown> | undefined,
): string {
  const fromActive = loaded?.[key];
  if (typeof fromActive === 'string') return fromActive;
  const fromEn = enLoaded?.[key];
  if (typeof fromEn === 'string') return fromEn;
  return bootstrapTranslation(lang, key) ?? key;
}

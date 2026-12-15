import {
  type Checkpoint,
  type CheckpointEntry,
  createBudget,
  type TranslateModuleOptions,
  type Translator,
  translateModule,
} from '../../../scripts/i18n-translate-core.mjs';

export const EN = {
  title: 'Settings',
  greeting: 'Hello {{name}}',
  count: '{{count}} scenes',
  brand: 'WorldScript Studio',
  save: 'Save',
};
export const EMPTY: Checkpoint = { entries: {}, legacy: new Set() };
export const noSleep = { retries: 2, baseDelayMs: 0, sleep: async () => {} };

/** Fake provider: prefixes "vi:" and keeps placeholders, unless a hook overrides a text. */
export function fakeTranslator(
  override: (text: string) => string | Error | undefined = () => undefined,
) {
  const calls: string[][] = [];
  const translator: Translator = {
    async translateBatch(texts) {
      calls.push(texts);
      return texts.map((text) => {
        const result = override(text);
        if (result instanceof Error) throw result;
        return result ?? `vi:${text}`;
      });
    },
  };
  return { translator, calls };
}

export async function run(
  opts: Partial<Parameters<typeof translateModule>[0]> & { translator: Translator | null },
) {
  const saved: Array<{
    values: Record<string, unknown>;
    entries: Record<string, CheckpointEntry>;
  }> = [];
  const options = {
    en: EN,
    existing: {},
    checkpoint: EMPTY,
    budget: createBudget(10_000),
    memory: new Map(),
    lang: 'vi',
    retry: noSleep,
    persist: (values, entries) => {
      saved.push({ values, entries });
      return undefined;
    },
    ...opts,
  } as TranslateModuleOptions;
  const report = await translateModule(options);
  return { report, last: saved.at(-1), saved };
}

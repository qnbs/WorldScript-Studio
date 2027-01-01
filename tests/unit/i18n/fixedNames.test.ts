// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const LOCALES = join(__dirname, '../../../locales');

/** Examples to type in exactly like this. */
const EXACT = [
  'settings.openRouter.customModelPlaceholder',
  'settings.openRouter.apiKeyPlaceholder',
  'settings.collaboration.webrtcSignalingUrlsPlaceholder',
  'lora.onboarding.installCmd',
];

/** Names and commands that stay the same in every language. The short stems allow endings. */
const NAMES = [
  'ollama serve',
  'Ollam',
  'OpenRouter',
  'Claude',
  'Gemini',
  'OpenAI',
  'WebGPU',
  'WebLLM',
  'Transformers.js',
  'ONNX',
  'Llama',
  'Whisper',
  'LanguageTool',
  'GitHub',
  'WorldScript',
];

/** All texts of a language but the help articles, which are still English in the Beta languages. */
function texts(language: string): Record<string, string> {
  const folder = join(LOCALES, language);
  return Object.assign(
    {},
    ...readdirSync(folder)
      .filter((file) => file.endsWith('.json') && file !== 'help.json')
      .map((file) => JSON.parse(readFileSync(join(folder, file), 'utf8'))),
  );
}

const english = texts('en');
const languages = readdirSync(LOCALES, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== 'en')
  .map((entry) => entry.name);

describe.each(languages)('names and examples in %s (#1484)', (language) => {
  const translated = texts(language);

  it('keeps examples to type in as they are', () => {
    for (const key of EXACT) expect(translated[key], key).toBe(english[key]);
  });

  it('does not translate product names and commands', () => {
    const lost = Object.entries(english).flatMap(([key, source]) =>
      NAMES.filter((name) => source.includes(name) && !translated[key]?.includes(name)).map(
        (name) => `${key}: ${name}`,
      ),
    );
    expect(lost).toEqual([]);
  });
});

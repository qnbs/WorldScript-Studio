import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// #1475: without these texts macOS refuses the microphone and speech recognition without asking the user.
describe('macOS usage descriptions', () => {
  const plist = readFileSync(resolve(process.cwd(), 'src-tauri/Info.plist'), 'utf8');

  it.each(['NSMicrophoneUsageDescription', 'NSSpeechRecognitionUsageDescription'])(
    '%s explains the access',
    (key) => {
      const text = new RegExp(`<key>${key}</key>\\s*<string>([^<]+)</string>`).exec(plist)?.[1];
      expect(text?.trim().length).toBeGreaterThan(30);
    },
  );
});

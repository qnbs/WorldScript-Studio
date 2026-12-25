/** The project of the update test, and what of it is stored on disk. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import LZString from 'lz-string';
import { digest } from './packages.mjs';

const TITLE = 'Das Haus am Siel';
export const TYPED = ' Größe, Straße, „Anführung“ – 日本語, عربي, 🌊 kurz vor dem Update.';
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const chapter = (number, paragraphs) =>
  Array.from(
    { length: paragraphs },
    (_, i) =>
      `Kapitel ${number}, Absatz ${i + 1}: „Marten“ schwieg – wie immer; 100 % Nebel & <Salz>.`,
  ).join('\n\n');

export const PROJECT = {
  id: 'desktop-update-test',
  title: TITLE,
  logline: 'Eine Straße taucht aus dem Watt auf.',
  author: 'Prüferin Müller',
  characters: [
    { id: 'char-1', name: 'Jette Ø. Nissen', backstory: 'Herkunft', avatarBase64: PIXEL },
  ],
  worlds: [{ id: 'world-1', name: 'Watt', description: 'flach', timeline: [], locations: [] }],
  manuscript: Array.from({ length: 12 }, (_, i) => ({
    id: `sec-${i + 1}`,
    title: `Kapitel ${i + 1} – Ebbe`,
    content: chapter(i + 1, i === 3 ? 600 : 20),
  })),
};

const files = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.join(entry.parentPath, entry.name))
    : [];
const PACKED = '\x00lz1\x00';
function decode(file) {
  const raw = readFileSync(file, 'utf8');
  if (!raw.startsWith(PACKED)) return JSON.parse(raw);
  return JSON.parse(LZString.decompressFromUTF16(raw.slice(PACKED.length)));
}

/** Everything of the project that lies on disk: its data, the settings and the pictures. */
export function stored(data) {
  const projects = files(path.join(data, 'projects'))
    .filter((file) => path.basename(file) === 'project.json')
    .map(decode)
    .filter((project) => project.title === TITLE);
  if (projects.length !== 1)
    throw new Error(`expected one stored project, found ${projects.length}`);
  const settings = path.join(data, 'config', 'settings.json');
  const pictures = files(path.join(data, 'images')).map((file) => [
    path.relative(data, file),
    digest(file),
  ]);
  return {
    project: projects[0],
    // The app writes this file only once a setting differs from its default.
    settings: existsSync(settings) ? JSON.parse(readFileSync(settings, 'utf8')) : {},
    pictures: Object.fromEntries(pictures),
  };
}

/** Every value of `before` that is missing or different in `after`; new values are no loss. */
export function losses(before, after, at = '') {
  if (before === null || typeof before !== 'object')
    return Object.is(before, after) ? [] : [`${at}: ${JSON.stringify(before)?.slice(0, 80)}`];
  if (after === null || typeof after !== 'object') return [`${at}: missing`];
  if (Array.isArray(before) && before.length !== after.length)
    return [`${at}: ${before.length} entries became ${after.length}`];
  return Object.keys(before).flatMap((key) => losses(before[key], after[key], `${at}/${key}`));
}

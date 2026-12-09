import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseImportedProjectDocument } from '../../services/projectImportSchema';

// The install screenshots are captured from this synthetic project (scripts/pwa-assets/capture-screenshots.mjs).
// It must stay importable through the same admission path as a user's file, or the capture silently shows a blank app.
describe('PWA screenshot project', () => {
  const text = readFileSync('scripts/pwa-assets/screenshot-project.json', 'utf8');

  it('is admitted by the real project import', () => {
    const { project } = parseImportedProjectDocument(text);
    expect(project.title).toBe('The Lantern Tide');
    expect(project.manuscript).toHaveLength(3);
  });

  it('contains only invented content: no email, URL or absolute path', () => {
    const forbidden: [string, RegExp][] = [
      ['email address', /[\w.+-]+@[\w-]+\.[\w.-]+/],
      ['URL with a scheme', /\b[a-z][a-z0-9+.-]*:\/\//i],
      ['web address', /\bwww\./i],
      ['Windows drive or UNC path', /[A-Za-z]:[\\/]|\\\\[\w.-]+\\/],
      ['Unix absolute path', /(?:^|[\s"'(=])\/[\w.~-]+(?:\/[\w.~-]+)+/],
    ];
    for (const [label, pattern] of forbidden) {
      expect(text, label).not.toMatch(pattern);
    }
  });

  it('is captured as exactly the screenshots the manifest declares', () => {
    // Static check on the capture script's shot list: scope is the file names it writes, not its behaviour.
    const script = readFileSync('scripts/pwa-assets/capture-screenshots.mjs', 'utf8');
    const captured = [...script.matchAll(/file:\s*'([^']+)'/g)].map((m) => m[1]).sort();
    const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8')) as {
      screenshots: { src: string }[];
    };
    const declared = manifest.screenshots.map((s) => s.src.replace(/^screenshots\//, '')).sort();
    expect(captured).toEqual(declared);
  });
});

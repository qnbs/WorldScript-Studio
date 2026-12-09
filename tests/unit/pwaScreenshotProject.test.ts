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
    expect(text).not.toMatch(/@[\w-]+\.\w{2,}|https?:\/\/|\/home\/|[A-Z]:\\/);
  });
});

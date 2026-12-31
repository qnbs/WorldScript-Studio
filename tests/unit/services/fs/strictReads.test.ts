import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FsProjectStore } from '../../../../services/fs/projectFsStore';

/** Undoing a restore deletes what was not there before, so "not there" must never mean "not readable". */

const files = vi.hoisted(() => new Map<string, string | Uint8Array>());

vi.mock('../../../../services/desktopPlatform', () => ({
  desktopPlatform: {
    runtime: { isDesktop: true, os: null },
    filesystem: {
      exists: async (path: string) => files.has(path),
      readFile: async (path: string) => files.get(path),
      readTextFile: async (path: string) => files.get(path),
      mkdir: async () => undefined,
    },
    dialogs: {},
    persistence: {
      appDataDir: async () => '/app',
      join: async (...parts: string[]) => parts.join('/'),
    },
  },
}));

const BYTES = '/app/projects/p1/binder/a1.bin';
const META = '/app/projects/p1/binder/a1.meta.json';
const CODEX = '/app/projects/p1/codex/codex.snap';
const meta = { mimeType: 'text/plain', originalFileName: 'a.txt', byteSize: 2 };
const file = { projectId: 'p1', assetId: 'a1' };

describe('reading a stored file before it is replaced', () => {
  let store: FsProjectStore;

  beforeEach(() => {
    files.clear();
    store = new FsProjectStore();
  });

  it('answers null when nothing is there', async () => {
    expect(await store.getBinderAssetStrict(file)).toBeNull();
    expect(await store.getStoryCodexStrict(file)).toBeNull();
  });

  it('returns what is there', async () => {
    files.set(BYTES, new Uint8Array([1, 2])).set(META, JSON.stringify(meta));
    files.set(CODEX, JSON.stringify({ projectId: 'p1', summary: 'Sea' }));
    expect((await store.getBinderAssetStrict(file))?.meta).toEqual(meta);
    expect(await store.getStoryCodexStrict(file)).toMatchObject({ summary: 'Sea' });
  });

  it.each([
    ['its description is missing', undefined],
    ['its description is damaged', '{'],
    ['its size does not match', JSON.stringify({ ...meta, byteSize: 9 })],
  ])('refuses a research file when %s, which looks like nothing elsewhere', async (_why, text) => {
    files.set(BYTES, new Uint8Array([1, 2]));
    if (text !== undefined) files.set(META, text);
    await expect(store.getBinderAssetStrict(file)).rejects.toThrow();
    expect(await store.getBinderAsset('p1', 'a1')).toBeNull();
  });

  it.each(['{', 'null'])(
    'refuses a damaged codex, which looks like nothing elsewhere: %s',
    async (text) => {
      files.set(CODEX, text);
      await expect(store.getStoryCodexStrict(file)).rejects.toThrow();
      expect(await store.getStoryCodex('p1')).toBeNull();
    },
  );
});

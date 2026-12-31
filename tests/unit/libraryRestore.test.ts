// QNBS-v3 (#1525): real storage (fake-indexeddb), real encryption and the real import, so a backup is proven to come back, not only to decrypt.
import { clearAllListeners } from '@reduxjs/toolkit';
import { IDBFactory } from 'fake-indexeddb';
import JSZip from 'jszip';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AppDispatch, type RootState, setupStore } from '../../app/store';
import type { ProjectData } from '../../features/project/projectSlice';
import { importProjectThunk } from '../../features/project/thunks/projectManagementThunks';
import { dbService } from '../../services/dbService';
import type { TauriApis } from '../../services/fs/fsCore';
import { FsProjectStore } from '../../services/fs/projectFsStore';
import {
  buildEncryptedLibraryZipBlob,
  collectLibraryBackupPayload,
  decryptLibraryZipBlob,
  encryptLibraryInnerBytes,
  type LibraryBackupPayload,
  type StoredStoryProject,
} from '../../services/libraryBackupService';
import {
  listRestorableProjects,
  OpenProjectNotKeptError,
  restoreLibraryProject,
} from '../../services/libraryRestore';
import {
  assertCanonicalAutosaveSucceeded,
  saveAutosaveSnapshotCanonical,
} from '../../services/projectAutosaveCanonicalWriter';
import * as egress from '../../services/projectCanonicalEgress';
import * as safeSession from '../../services/startupSafeSession';
import { _resetDbForTest } from '../../services/storage';
import { IdbProjectCanonicalAuthority } from '../../services/storage/idbProjectCanonicalAuthority';
import type { BinderAssetPayload } from '../../services/storageBackend';
import { storageService } from '../../services/storageService';

const PASS = 'correct horse battery';
const AVATAR = 'data:image/png;base64,QVZBVEFS';
const AMBIANCE = 'data:image/png;base64,V09STEQ=';

const novel = {
  schemaVersion: 1,
  id: 'novel',
  title: 'The Lighthouse',
  logline: 'A keeper waits.',
  characters: [{ id: 'c1', name: 'Mara', hasAvatar: true }],
  worlds: [{ id: 'w1', name: 'The Bay', hasAmbianceImage: true }],
  outline: [],
  manuscript: [
    { id: 's1', title: 'One', content: 'The lamp went out.' },
    { id: 's2', title: 'Two', content: 'Nobody came.' },
  ],
  futureWidget: { keep: ['me'] },
};

interface TestStore {
  dispatch: AppDispatch;
  getState: () => RootState;
}

const newStore = () => setupStore() as unknown as TestStore;

/** Just enough of the desktop file system for project and picture files. */
function memoryFiles(files: Map<string, string>): TauriApis {
  const below = (dir: string) => [...files.keys()].filter((path) => path.startsWith(`${dir}/`));
  const read = async (path: string) => {
    const text = files.get(path);
    if (text === undefined) throw new Error(`ENOENT ${path}`);
    return text;
  };
  return {
    appDataDir: async () => '/app',
    join: async (...parts: string[]) => parts.join('/'),
    exists: async (path: string) => files.has(path) || below(path).length > 0,
    mkdir: async () => undefined,
    readTextFile: read,
    writeTextFile: async (path: string, text: string) => void files.set(path, text),
    remove: async (path: string) => void files.delete(path),
    rename: async (from: string, to: string) => {
      files.set(to, await read(from));
      files.delete(from);
    },
    readDir: async (dir: string) =>
      [...new Set(below(dir).map((path) => path.slice(dir.length + 1).split('/')[0]))].map(
        (name) => ({ name }),
      ),
  } as unknown as TauriApis;
}

// QNBS-v3: the app has one store per window; here the automatic save of an earlier test's store would write into the next test's profile.
beforeAll(() => {
  newStore().dispatch(clearAllListeners());
});

function emptyProfile(): void {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTest();
}

// QNBS-v3: jsdom Blobs do not survive fake-indexeddb's structured clone, so only research files use this stand-in.
function useInMemoryResearchFiles(): void {
  const files = new Map<string, BinderAssetPayload>();
  const key = (projectId: string, assetId: string) => `${projectId}/${assetId}`;
  vi.spyOn(storageService, 'saveBinderAsset').mockImplementation(async (p, a, data, meta) => {
    files.set(key(p, a), { data, meta });
  });
  vi.spyOn(storageService, 'getBinderAsset').mockImplementation(
    async (p, a) => files.get(key(p, a)) ?? null,
  );
  vi.spyOn(storageService, 'getBinderAssetStrict').mockImplementation(
    async ({ projectId, assetId }) => files.get(key(projectId, assetId)) ?? null,
  );
  vi.spyOn(storageService, 'deleteBinderAsset').mockImplementation(async (p, a) => {
    files.delete(key(p, a));
  });
  vi.spyOn(storageService, 'listBinderAssetIds').mockImplementation(async (p) =>
    [...files.keys()].filter((k) => k.startsWith(`${p}/`)).map((k) => k.slice(p.length + 1)),
  );
}

async function seedProfile(): Promise<void> {
  const store = newStore();
  const imported = await store.dispatch(
    importProjectThunk(new File([JSON.stringify(novel)], 'novel.json')),
  );
  if (!importProjectThunk.fulfilled.match(imported)) throw new Error('seed failed');
  // QNBS-v3: the writer the app itself uses in the browser; `storageService.saveProject` drops fields this version does not know. The first save creates the project, the second puts the novel's own text in its place.
  const writer = new IdbProjectCanonicalAuthority();
  for (const options of [{}, { replacement: true, replacementRaw: JSON.stringify(novel) }]) {
    assertCanonicalAutosaveSucceeded(
      await saveAutosaveSnapshotCanonical(imported.payload as ProjectData, writer, options),
    );
  }
  await storageService.saveImage('c1', AVATAR, 'novel');
  await storageService.saveImage('w1', AMBIANCE, 'novel');
  await storageService.saveBinderAsset('novel', 'a1', new Uint8Array([1, 2, 250]).buffer, {
    mimeType: 'application/pdf',
    originalFileName: 'tides.pdf',
    byteSize: 3,
  });
  await storageService.saveStoryCodex({
    projectId: 'novel',
    extractedAt: '2026-12-01',
    entities: [],
    summary: 'Sea',
  });
  await storageService.saveSnapshotText(
    'First draft',
    JSON.stringify({ ...novel, manuscript: [{ id: 's1', title: 'One', content: 'Old lamp.' }] }),
  );
}

// QNBS-v3: the key derivation is slow on purpose, so only the first test goes through the encrypted file.
async function seedAndBackUp(): Promise<LibraryBackupPayload> {
  await seedProfile();
  return JSON.parse(JSON.stringify(await collectLibraryBackupPayload())) as LibraryBackupPayload;
}

function restoreInto(
  store: TestStore,
  payload: LibraryBackupPayload,
  keepOpen: Parameters<typeof restoreLibraryProject>[0]['keepOpen'] = null,
) {
  return restoreLibraryProject({
    payload,
    index: 0,
    keepOpen,
    importFile: (file) => store.dispatch(importProjectThunk(file)).unwrap(),
  });
}

const editorProject = (store: TestStore) => store.getState().project.present.data;

describe('library backup and restore', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    emptyProfile();
    useInMemoryResearchFiles();
  });

  it('brings text, pictures, research files, codex and versions back on an empty profile', async () => {
    await seedProfile();
    const payload = await decryptLibraryZipBlob(await buildEncryptedLibraryZipBlob(PASS), PASS);
    expect(listRestorableProjects(payload)).toEqual([
      {
        index: 0,
        title: 'The Lighthouse',
        chapters: 2,
        words: 6,
        versions: 1,
        researchFiles: 1,
        pictures: 2,
        missingPictures: 0,
        readable: true,
      },
    ]);
    emptyProfile();
    const store = newStore();

    expect(await restoreInto(store, payload)).toEqual({ skipped: 0 });

    const restored = editorProject(store);
    const id = restored.id as string;
    expect(id).not.toBe('novel');
    expect(restored.title).toBe('The Lighthouse');
    expect(restored.manuscript).toEqual(novel.manuscript);
    expect(restored.characters.entities['c1']).toMatchObject({ name: 'Mara', hasAvatar: true });
    expect(restored.characters.entities['c1']).not.toHaveProperty('avatarBase64');
    expect(await storageService.getImage('c1', id)).toBe(AVATAR);
    expect(await storageService.getImage('w1', id)).toBe(AMBIANCE);
    const asset = await storageService.getBinderAsset(id, 'a1');
    expect([...new Uint8Array(asset?.data ?? new ArrayBuffer(0))]).toEqual([1, 2, 250]);
    expect(asset?.meta.originalFileName).toBe('tides.pdf');
    expect(await storageService.getStoryCodex(id)).toMatchObject({ projectId: id, summary: 'Sea' });

    const [version] = await storageService.listSnapshots();
    expect(version?.name).toMatch(/^First draft \(.+\)$/);
    const old = await storageService.restoreSnapshot(version?.id as number, restored);
    expect(old.project).toMatchObject({ id, manuscript: [{ content: 'Old lamp.' }] });
  });

  it('keeps fields this version does not know in the text the first save starts from', async () => {
    const payload = await seedAndBackUp();
    const importFile = vi.fn<(file: File) => Promise<void>>().mockResolvedValue();
    await restoreLibraryProject({ payload, index: 0, keepOpen: null, importFile });
    const file = importFile.mock.calls[0]?.[0] as File;
    expect(JSON.parse(await file.text())).toMatchObject({ futureWidget: { keep: ['me'] } });
  });

  it('leaves everything stored under the old id untouched and keeps the open project as a version', async () => {
    const payload = await seedAndBackUp();
    await storageService.saveImage('c1', 'data:image/png;base64,TkVXRVI=', 'novel');
    const store = newStore();
    const open = {
      ...novel,
      title: 'Newer',
      manuscript: [{ id: 'n', title: 'N', content: 'New text' }],
    };

    await restoreInto(store, payload, {
      project: open as unknown as StoredStoryProject,
      label: 'Before restoring: Newer',
    });

    expect(await storageService.getImage('c1', 'novel')).toBe('data:image/png;base64,TkVXRVI=');
    const kept = (await storageService.listSnapshots()).find((s) => s.name.startsWith('Before'));
    const back = await storageService.restoreSnapshot(kept?.id as number, editorProject(store));
    expect(back.project).toMatchObject({ title: 'Newer', manuscript: [{ content: 'New text' }] });
  });

  it('changes nothing when the open project cannot be kept', async () => {
    const payload = await seedAndBackUp();
    const store = newStore();
    const before = editorProject(store);
    vi.spyOn(egress, 'loadCanonicalEgressRaw').mockRejectedValue(new Error('refused'));

    await expect(
      restoreInto(store, payload, { project: novel as unknown as StoredStoryProject, label: 'x' }),
    ).rejects.toBeInstanceOf(OpenProjectNotKeptError);

    expect(editorProject(store)).toBe(before);
    expect(await storageService.listSnapshots()).toHaveLength(1);
  });

  it('removes what it wrote when the project itself is refused', async () => {
    const payload = await seedAndBackUp();
    const saved = vi.mocked(storageService.saveBinderAsset);
    saved.mockClear();
    await expect(
      restoreLibraryProject({
        payload,
        index: 0,
        keepOpen: null,
        importFile: () => Promise.reject(new Error('disk full')),
      }),
    ).rejects.toThrow('disk full');
    const id = saved.mock.calls[0]?.[0] as string;
    expect(await storageService.listBinderAssetIds(id)).toEqual([]);
    expect(await storageService.getStoryCodex(id)).toBeNull();
    expect(await storageService.listSnapshots()).toHaveLength(1);
  });

  it('gives the open project its files back when a second restore in a safe session fails', async () => {
    const payload = await seedAndBackUp();
    vi.spyOn(safeSession, 'getSafeSessionProjectId').mockReturnValue('session');
    const meta = { mimeType: 'text/plain', originalFileName: 'mine.txt', byteSize: 1 };
    await storageService.saveBinderAsset('session', 'a1', new Uint8Array([7]).buffer, meta);
    const codex = {
      projectId: 'session',
      extractedAt: '2026-12-30',
      entities: [],
      summary: 'Mine',
    };
    await storageService.saveStoryCodex(codex);
    const importFile = () => Promise.reject(new Error('disk full'));
    await expect(
      restoreLibraryProject({ payload, index: 0, keepOpen: null, importFile }),
    ).rejects.toThrow('disk full');
    expect((await storageService.getBinderAsset('session', 'a1'))?.meta).toEqual(meta);
    expect(await storageService.getStoryCodex('session')).toMatchObject(codex);
  });

  it('brings a research file back when writing the new one breaks off halfway', async () => {
    const payload = await seedAndBackUp();
    vi.spyOn(safeSession, 'getSafeSessionProjectId').mockReturnValue('session');
    const meta = { mimeType: 'text/plain', originalFileName: 'mine.txt', byteSize: 1 };
    await storageService.saveBinderAsset('session', 'a1', new Uint8Array([7]).buffer, meta);
    // The desktop app writes the file first and its description second; here the second write fails.
    const write = vi.mocked(storageService.saveBinderAsset);
    const working = write.getMockImplementation() as typeof storageService.saveBinderAsset;
    write.mockImplementationOnce(async (projectId, assetId, data) => {
      await working(projectId, assetId, data, meta);
      throw new Error('disk full');
    });
    expect(await restoreInto(newStore(), payload)).toEqual({ skipped: 1 });
    const kept = await storageService.getBinderAsset('session', 'a1');
    expect([...new Uint8Array(kept?.data ?? new ArrayBuffer(0))]).toEqual([7]);
  });

  it('leaves a research file and a codex alone that are there but cannot be read', async () => {
    const payload = await seedAndBackUp();
    vi.spyOn(safeSession, 'getSafeSessionProjectId').mockReturnValue('session');
    const unreadable = () => Promise.reject(new Error('damaged'));
    vi.mocked(storageService.getBinderAssetStrict).mockImplementation(unreadable);
    vi.spyOn(storageService, 'getStoryCodexStrict').mockImplementation(unreadable);
    const touches = [
      vi.mocked(storageService.saveBinderAsset),
      vi.mocked(storageService.deleteBinderAsset),
      vi.spyOn(storageService, 'saveStoryCodex'),
      vi.spyOn(storageService, 'deleteStoryCodex'),
    ];
    for (const touch of touches) touch.mockClear();
    expect(await restoreInto(newStore(), payload)).toEqual({ skipped: 2 });
    for (const touch of touches) expect(touch).not.toHaveBeenCalled();
  });

  it('tells what the browser storage cannot read from what it does not hold', async () => {
    const asset = { projectId: 'novel', assetId: 'a1' };
    vi.mocked(storageService.getBinderAssetStrict).mockRestore();
    const read = vi.spyOn(dbService, 'getBinderAsset').mockResolvedValue(null);
    const list = vi.spyOn(dbService, 'listBinderAssetIds').mockResolvedValue(['a1']);
    await expect(storageService.getBinderAssetStrict(asset)).rejects.toThrow('cannot be read');
    list.mockResolvedValue([]);
    expect(await storageService.getBinderAssetStrict(asset)).toBeNull();
    read.mockRestore();
    list.mockRestore();

    expect(await storageService.getStoryCodexStrict(asset)).toBeNull();
    vi.spyOn(dbService, 'getStoryCodex').mockResolvedValueOnce({} as never);
    await expect(storageService.getStoryCodexStrict(asset)).rejects.toThrow('damaged');
  });

  it('asks the desktop storage itself, which knows a damaged file from a missing one', async () => {
    const asset = { projectId: 'novel', assetId: 'a1' };
    vi.mocked(storageService.getBinderAssetStrict).mockRestore();
    const damaged = vi.fn().mockRejectedValue(new Error('damaged'));
    const desktop = { getBinderAssetStrict: damaged, getStoryCodexStrict: damaged };
    const service = storageService as unknown as { getBackend: () => Promise<unknown> };
    vi.spyOn(service, 'getBackend').mockResolvedValue(desktop);
    await expect(storageService.getBinderAssetStrict(asset)).rejects.toThrow('damaged');
    await expect(storageService.getStoryCodexStrict(asset)).rejects.toThrow('damaged');
    expect(damaged.mock.calls).toEqual([[asset], [asset]]);
  });

  it('gives a shared id its picture only where the project shows one', async () => {
    const payload = await seedAndBackUp();
    const [bundle] = payload.projects;
    if (!bundle?.projectRaw) throw new Error('no project');
    bundle.projectRaw = bundle.projectRaw
      .replaceAll('"c1"', '"w1"')
      .replace('"hasAvatar":true', '"hasAvatar":false');
    bundle.images = [{ id: 'w1', data: AMBIANCE }];
    const store = newStore();
    await restoreInto(store, payload);
    expect(editorProject(store).characters.entities['w1']?.hasAvatar).toBe(false);
    expect(editorProject(store).worlds.entities['w1']?.hasAmbianceImage).toBe(true);
  });

  it('restores the text even when a version and a research file are damaged, and counts them', async () => {
    const payload = await seedAndBackUp();
    const bundle = payload.projects[0];
    if (bundle?.binderAssets[0]) bundle.binderAssets[0].dataBase64 = '%%%';
    payload.snapshots = [{ id: 9, date: '2026-01-01', name: 'gone', wordCount: 0, data: null }];
    const store = newStore();
    expect(await restoreInto(store, payload)).toEqual({ skipped: 2 });
    expect(editorProject(store).manuscript).toEqual(novel.manuscript);
  });

  it('says how many pictures an older backup lacks', async () => {
    const payload = await seedAndBackUp();
    if (payload.projects[0]) delete payload.projects[0].images;
    expect(listRestorableProjects(payload)[0]).toMatchObject({ pictures: 0, missingPictures: 2 });
    expect(await restoreInto(newStore(), payload)).toEqual({ skipped: 0 });
  });

  it('never takes versions of another project, also when the backup holds only one', async () => {
    const payload = await seedAndBackUp();
    const [own] = payload.snapshots;
    if (!own) throw new Error('no version');
    const foreign = { ...novel, id: 'older-novel' };
    payload.snapshots = [
      own,
      { ...own, id: 21, name: 'foreign', data: foreign, dataRaw: null },
      { ...own, id: 22, name: 'foreign text', data: null, dataRaw: JSON.stringify(foreign) },
      // The text is what gets restored, so it decides, whatever the copy beside it says.
      { ...own, id: 25, name: 'own text', data: foreign, dataRaw: JSON.stringify(novel) },
      { ...own, id: 26, name: 'foreign beside own', data: novel, dataRaw: JSON.stringify(foreign) },
      // Names no project at all, so it stays with the only one there is.
      { ...own, id: 23, name: 'before ids', data: { ...novel, id: undefined }, dataRaw: null },
      { ...own, id: 24, name: 'damaged', data: null, dataRaw: '{' },
    ];
    expect(listRestorableProjects(payload)[0]?.versions).toBe(4);
    await restoreInto(newStore(), payload);
    const names = (await storageService.listSnapshots()).map(({ name }) => name);
    expect(names.filter((name) => name.startsWith('foreign'))).toEqual([]);
    expect(names.some((name) => name.startsWith('before ids'))).toBe(true);
    expect(names.some((name) => name.startsWith('own text'))).toBe(true);
  });

  it('takes only the versions of the chosen project from a backup with several', async () => {
    const payload = await seedAndBackUp();
    const [bundle] = payload.projects;
    if (!bundle) throw new Error('no project');
    payload.projects.push({ ...bundle, projectId: 'other', project: null, projectRaw: null });
    expect(listRestorableProjects(payload).map((p) => [p.versions, p.readable])).toEqual([
      [1, true],
      [0, false],
    ]);
  });
});

describe('pictures of desktop projects', () => {
  let files: Map<string, string>;
  let desktop: FsProjectStore;

  beforeEach(async () => {
    vi.restoreAllMocks();
    files = new Map();
    desktop = new FsProjectStore();
    const core = desktop as unknown as {
      getApis: () => Promise<TauriApis>;
      ensureAppDataPath: () => Promise<string>;
    };
    vi.spyOn(core, 'getApis').mockResolvedValue(memoryFiles(files));
    vi.spyOn(core, 'ensureAppDataPath').mockResolvedValue('/app');
    const backend = storageService as unknown as { getBackend: () => Promise<unknown> };
    vi.spyOn(backend, 'getBackend').mockResolvedValue(desktop);
    vi.spyOn(storageService, 'getStorageBackendKind').mockResolvedValue('filesystem');
    vi.spyOn(storageService, 'loadSettings').mockResolvedValue(null);
    await desktop.saveProject({ ...novel, id: 'my novel' } as never);
  });

  const picturesIn = async () => {
    const { projects } = await collectLibraryBackupPayload();
    return projects.map(({ projectId, project, images }) => [projectId, project?.id, images]);
  };

  it('finds them under the folder name and under the id when the two differ', async () => {
    await desktop.saveImage('c1', AVATAR, 'my novel');
    await desktop.saveImage('w1', AMBIANCE, 'my-novel');
    expect(await picturesIn()).toEqual([
      [
        'my-novel',
        'my novel',
        [
          { id: 'c1', data: AVATAR },
          { id: 'w1', data: AMBIANCE },
        ],
      ],
    ]);
  });

  it('reports an unreadable picture instead of dropping it silently', async () => {
    await desktop.saveImage('c1', AVATAR, 'my novel');
    await desktop.saveImage('w1', AMBIANCE, 'my novel');
    vi.spyOn(desktop, 'getQualifiedImage').mockImplementation(async (id) => {
      if (id === 'w1') throw new Error('EIO');
      return AVATAR;
    });
    const report = vi.fn();
    await buildEncryptedLibraryZipBlob(PASS, undefined, report);
    expect(report).toHaveBeenCalledWith(1);
  });

  it('claims pictures from old versions only for the project open in the app', async () => {
    files.set('/app/images/c1.png', AVATAR);
    vi.spyOn(storageService, 'getActiveProjectId').mockResolvedValue('another');
    expect(await picturesIn()).toEqual([['my-novel', 'my novel', []]]);
    expect(files.has('/app/images/.legacy-owner')).toBe(false);

    vi.mocked(storageService.getActiveProjectId).mockResolvedValue('my-novel');
    const opened = (await desktop.loadProject('my-novel')) as StoredStoryProject;
    expect(await picturesIn()).toEqual([['my-novel', 'my novel', [{ id: 'c1', data: AVATAR }]]]);
    expect(files.get('/app/images/.legacy-owner')).toBe(opened.id);
  });

  it('claims no picture from old versions when several projects exist and none is noted as open', async () => {
    files.set('/app/images/c1.png', AVATAR);
    vi.spyOn(storageService, 'getActiveProjectId').mockResolvedValue(null);
    for (const [path, text] of files) {
      if (path.includes('/my-novel/')) files.set(path.replace('/my-novel/', '/second/'), text);
    }
    expect((await picturesIn()).map(([id, , images]) => [id, images])).toEqual([
      ['my-novel', []],
      ['second', []],
    ]);
    expect(files.has('/app/images/.legacy-owner')).toBe(false);
  });
});

describe('files that are refused', () => {
  const zip = async (meta: object) => {
    const outer = new JSZip();
    outer.file('META.json', JSON.stringify(meta));
    outer.file('vault.bin', new Uint8Array([1, 2, 3]));
    return outer.generateAsync({ type: 'blob' });
  };

  it.each([
    ['no archive', () => Promise.resolve(new Blob(['hello'])), 'not-a-backup'],
    [
      'another ZIP',
      () => new JSZip().file('a.txt', 'a').generateAsync({ type: 'blob' }),
      'not-a-backup',
    ],
    ['another format', () => zip({ format: 'other' }), 'not-a-backup'],
    ['a newer version', () => zip({ format: 'worldscript-library-v2' }), 'newer-version'],
  ])('%s', async (_name, make, reason) => {
    await expect(decryptLibraryZipBlob(await make(), PASS)).rejects.toMatchObject({ reason });
  });

  it('an archive that opens but holds something else', async () => {
    const inner = await new JSZip()
      .file('payload.json', '{"format":')
      .generateAsync({ type: 'uint8array' });
    const { salt, iv, ciphertext } = await encryptLibraryInnerBytes(inner, PASS);
    const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
    const outer = new JSZip();
    outer.file(
      'META.json',
      JSON.stringify({
        format: 'worldscript-library-v1',
        kdf: 'PBKDF2-SHA256',
        iterations: 600_000,
        cipher: 'AES-GCM-256',
        saltBase64: base64(salt),
        ivBase64: base64(iv),
      }),
    );
    outer.file('vault.bin', ciphertext);
    const blob = await outer.generateAsync({ type: 'blob' });
    await expect(decryptLibraryZipBlob(blob, PASS)).rejects.toMatchObject({
      reason: 'not-a-backup',
    });
  });

  it('a wrong password', async () => {
    emptyProfile();
    const blob = await buildEncryptedLibraryZipBlob(PASS);
    await expect(decryptLibraryZipBlob(blob, 'nope')).rejects.toMatchObject({
      reason: 'wrong-password',
    });
  });
});

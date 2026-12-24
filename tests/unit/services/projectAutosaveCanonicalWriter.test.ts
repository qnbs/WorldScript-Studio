// @vitest-environment node
// QNBS-v3: node env avoids jsdom's non-functional indexedDB stub, same as the canonical authority test.
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjectData } from '../../../features/project/projectState';
import { getPersistedProjectPayload } from '../../../services/appBootstrap';
import { APP_DATA_STORE } from '../../../services/dbConstants';
import type { CanonicalAutosaveResult } from '../../../services/projectAutosaveCanonicalWriter';
import {
  assertCanonicalAutosaveSucceeded,
  buildInitialCanonicalRaw,
  saveAutosaveSnapshotCanonical,
} from '../../../services/projectAutosaveCanonicalWriter';
import { computeProjectSourceGeneration } from '../../../services/projectDocumentWriteback';
import { _resetDbForTest } from '../../../services/storage';
import type {
  CanonicalProjectAdmission,
  CommitCanonicalProjectEditResult,
  CommitLegacyToV1MigrationResult,
  CreateCanonicalProjectResult,
} from '../../../services/storage/idbProjectCanonicalAuthority';
import {
  baselineOfStoredProject,
  IdbProjectCanonicalAuthority,
} from '../../../services/storage/idbProjectCanonicalAuthority';
import { IdbProjectStore } from '../../../services/storage/idbProjectStore';
import { clearIdbEncryptionKey } from '../../../services/storage/storageEncryptionService';

// QNBS-v3: same mock discipline as appBootstrap.test.ts -- the real storageService module pulls the collab-transport vendor fork (y-webrtc/lib0), which cannot resolve under the node test env; only getPersistedProjectPayload is under test here.
vi.mock('../../../services/tauriRuntime', () => ({ isTauriRuntime: () => false }));
vi.mock('../../../services/dbService', () => ({ dbService: { loadState: vi.fn() } }));
vi.mock('../../../services/storageService', () => ({ storageService: {} }));
// QNBS-v3: idbProjectStore pulls collaborationService → @domain/collab-transport (y-webrtc/lib0), unresolvable under node env; only DEFAULT_WEBRTC_SIGNALING_URLS is needed and never on the loadState path.
vi.mock('../../../services/collaborationService', () => ({
  DEFAULT_WEBRTC_SIGNALING_URLS: [],
}));

type StoreWithObjectStoreAccess = {
  getObjectStore: (storeName: string, mode: IDBTransactionMode) => Promise<IDBObjectStore>;
};

const localStorageMock = (() => {
  const store: Record<string, string> = {};
  return {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      for (const k of Object.keys(store)) delete store[k];
    },
  };
})();
Object.defineProperty(global, 'localStorage', { value: localStorageMock, writable: true });

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTest();
  localStorageMock.clear();
  clearIdbEncryptionKey();
});

// QNBS-v3: overrides stay loosely typed -- fixtures only need the fields the lifecycle paths touch.
function snapshot(overrides: Record<string, unknown> = {}): ProjectData {
  return {
    id: 'default',
    title: 'My Story',
    logline: 'A logline.',
    characters: { ids: ['c1'], entities: { c1: { id: 'c1', name: 'Alice' } } },
    worlds: { ids: ['w1'], entities: { w1: { id: 'w1', name: 'Aldoria' } } },
    outline: [],
    manuscript: [],
    ...overrides,
  } as unknown as ProjectData;
}

function legacyRecordPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    title: 'My Legacy Story',
    logline: 'A legacy logline.',
    // QNBS-v3: an opaque field outside the import schema -- proves it survives migration AND the same-call edit commit.
    outlineNote: 'An opaque, Core-unmodeled field.',
    characters: { ids: ['c1'], entities: { c1: { id: 'c1', name: 'Alice' } } },
    worlds: { ids: [], entities: {} },
    ...overrides,
  };
}

async function seedProjectRecord(
  authority: IdbProjectCanonicalAuthority,
  value: unknown,
): Promise<void> {
  const store = await (authority as unknown as StoreWithObjectStoreAccess).getObjectStore(
    APP_DATA_STORE,
    'readwrite',
  );
  const transaction = store.transaction;
  await new Promise<void>((resolve, reject) => {
    store.put(value, 'project');
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error('seed transaction aborted'));
  });
}

async function readProjectRecord(authority: IdbProjectCanonicalAuthority): Promise<unknown> {
  const store = await (authority as unknown as StoreWithObjectStoreAccess).getObjectStore(
    APP_DATA_STORE,
    'readonly',
  );
  return new Promise((resolve, reject) => {
    const request = store.get('project');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const SCRIPTED_CURRENT_RAW = JSON.stringify({
  schemaVersion: 1,
  title: 'Persisted Story',
  characters: { ids: [], entities: {} },
  worlds: { ids: [], entities: {} },
});

function scriptedCurrentAdmission(generation = 'current-generation'): CanonicalProjectAdmission {
  return {
    status: 'CURRENT',
    currentRaw: SCRIPTED_CURRENT_RAW,
    generation,
    envelope: { kind: 'data', originalEnvelope: {} },
  };
}

function makeScriptedAuthority(input: {
  admissions: readonly CanonicalProjectAdmission[];
  creates?: readonly CreateCanonicalProjectResult[];
  migrations?: readonly CommitLegacyToV1MigrationResult[];
  edits?: readonly CommitCanonicalProjectEditResult[];
}): IdbProjectCanonicalAuthority & {
  loadCanonicalProjectAdmission: ReturnType<typeof vi.fn>;
  createCanonicalProjectIfAbsent: ReturnType<typeof vi.fn>;
  commitLegacyToV1Migration: ReturnType<typeof vi.fn>;
  commitCanonicalProjectEdit: ReturnType<typeof vi.fn>;
} {
  const next = <T>(values: readonly T[], index: { value: number }): T => {
    if (index.value >= values.length) throw new Error('scripted authority ran out of results');
    const value = values[index.value++];
    if (value === undefined) throw new Error('scripted authority ran out of results');
    return value;
  };
  const admissionIndex = { value: 0 };
  const createIndex = { value: 0 };
  const migrationIndex = { value: 0 };
  const editIndex = { value: 0 };
  const authority = {
    loadCanonicalProjectAdmission: vi.fn(async () => next(input.admissions, admissionIndex)),
    createCanonicalProjectIfAbsent: vi.fn(async (_params: { currentRaw: string }) =>
      next(input.creates ?? [], createIndex),
    ),
    commitLegacyToV1Migration: vi.fn(async () => next(input.migrations ?? [], migrationIndex)),
    commitCanonicalProjectEdit: vi.fn(async (_params: unknown) =>
      next(input.edits ?? [], editIndex),
    ),
  };
  return authority as unknown as IdbProjectCanonicalAuthority & {
    loadCanonicalProjectAdmission: ReturnType<typeof vi.fn>;
    createCanonicalProjectIfAbsent: ReturnType<typeof vi.fn>;
    commitLegacyToV1Migration: ReturnType<typeof vi.fn>;
    commitCanonicalProjectEdit: ReturnType<typeof vi.fn>;
  };
}

describe('saveAutosaveSnapshotCanonical', () => {
  it.each([
    { status: 'REFUSED', reason: 'FUTURE' },
    { status: 'CONFLICT' },
    { status: 'VERIFICATION_FAILED', reason: 'round-trip failed' },
    { status: 'MALFORMED_SOURCE', reason: 'invalid carrier' },
  ] satisfies CanonicalAutosaveResult[])('rejects non-committing result %o', (result) => {
    expect(() => assertCanonicalAutosaveSucceeded(result)).toThrow(
      `Canonical autosave did not commit (${result.status})`,
    );
  });

  it('ABSENT: atomically creates the canonical CURRENT record in the browser { data } envelope', async () => {
    const authority = new IdbProjectCanonicalAuthority();

    const result = await saveAutosaveSnapshotCanonical(snapshot(), authority);

    expect(result.status).toBe('CREATED');
    const admission = await authority.loadCanonicalProjectAdmission();
    expect(admission.status).toBe('CURRENT');
  });

  it('ABSENT: the created record cold-boots through the ordinary IDB load/bootstrap path with content and schema metadata intact', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    const created = await saveAutosaveSnapshotCanonical(snapshot(), authority);
    expect(created.status).toBe('CREATED');

    // QNBS-v3: a record the canonical authority can read but appBootstrap cannot hydrate would be a first-save that vanishes on reload -- this is the real cold-boot regression for the { data: ... } envelope contract.
    const state = await new IdbProjectStore().loadState();
    expect(state).toBeDefined();
    const payload = getPersistedProjectPayload(state?.project);
    expect(payload).toBeDefined();
    expect(payload?.title).toBe('My Story');
    expect(payload?.characters.ids).toEqual(['c1']);
    expect(payload?.worlds.ids).toEqual(['w1']);
    expect((payload as unknown as Record<string, unknown>)['schemaVersion']).toBe(1);
  });

  it('ABSENT: a runtime-extra schemaVersion on the snapshot is discarded in favor of the authority-owned CURRENT version', async () => {
    const authority = new IdbProjectCanonicalAuthority();

    const result = await saveAutosaveSnapshotCanonical(snapshot({ schemaVersion: 999 }), authority);

    expect(result.status).toBe('CREATED');
    const admission = await authority.loadCanonicalProjectAdmission();
    if (admission.status !== 'CURRENT') throw new Error('expected CURRENT');
    expect(JSON.parse(admission.currentRaw)).toMatchObject({ schemaVersion: 1 });
  });

  it('CURRENT: commits the bridge edit and durably persists the snapshot changes', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    await saveAutosaveSnapshotCanonical(snapshot(), authority);

    const result = await saveAutosaveSnapshotCanonical(
      snapshot({
        title: 'Renamed Story',
        characters: { ids: ['c1'], entities: { c1: { id: 'c1', name: 'Alice Renamed' } } },
      }),
      authority,
    );

    expect(result.status).toBe('SAVED');
    const admission = await authority.loadCanonicalProjectAdmission();
    if (admission.status !== 'CURRENT') throw new Error('expected CURRENT');
    const parsed = JSON.parse(admission.currentRaw) as {
      title: string;
      characters: { entities: Record<string, { name: string }> };
    };
    expect(parsed.title).toBe('Renamed Story');
    expect(parsed.characters.entities['c1']?.name).toBe('Alice Renamed');
  });

  it('LEGACY_UNVERSIONED: migrates durably and saves the current snapshot edits in the SAME call', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    await seedProjectRecord(authority, { data: legacyRecordPayload() });

    const result = await saveAutosaveSnapshotCanonical(
      snapshot({ title: 'Edited After Migration' }),
      authority,
    );

    expect(result.status).toBe('MIGRATED_AND_SAVED');
    const admission = await authority.loadCanonicalProjectAdmission();
    if (admission.status !== 'CURRENT') throw new Error('expected CURRENT');
    const parsed = JSON.parse(admission.currentRaw) as {
      schemaVersion: number;
      title: string;
      outlineNote: string;
    };
    expect(parsed.schemaVersion).toBe(1);
    // QNBS-v3: the current Redux snapshot's newer edit landed in the same call...
    expect(parsed.title).toBe('Edited After Migration');
    // QNBS-v3: ...and the opaque legacy field survived both the migration stamp and the follow-up edit commit.
    expect(parsed.outlineNote).toBe('An opaque, Core-unmodeled field.');
  });

  it('allows one create-conflict re-evaluation, then commits the CURRENT edit without another admission', async () => {
    const authority = makeScriptedAuthority({
      admissions: [{ status: 'ABSENT' }, scriptedCurrentAdmission()],
      creates: [{ status: 'CONFLICT' }],
      edits: [{ status: 'COMMITTED', generation: 'saved-generation' }],
    });

    const result = await saveAutosaveSnapshotCanonical(snapshot(), authority);

    expect(result).toEqual({ status: 'SAVED', generation: 'saved-generation' });
    expect(authority.loadCanonicalProjectAdmission).toHaveBeenCalledTimes(2);
    expect(authority.createCanonicalProjectIfAbsent).toHaveBeenCalledTimes(1);
    expect(authority.commitCanonicalProjectEdit).toHaveBeenCalledTimes(1);
  });

  it('does not retry an edit conflict', async () => {
    const authority = makeScriptedAuthority({
      admissions: [scriptedCurrentAdmission()],
      edits: [{ status: 'CONFLICT' }],
    });

    const result = await saveAutosaveSnapshotCanonical(snapshot(), authority);

    expect(result.status).toBe('CONFLICT');
    expect(authority.loadCanonicalProjectAdmission).toHaveBeenCalledTimes(1);
    expect(authority.commitCanonicalProjectEdit).toHaveBeenCalledTimes(1);
  });

  it('maps an edit-time generation contradiction to a typed refusal', async () => {
    const authority = makeScriptedAuthority({
      admissions: [scriptedCurrentAdmission()],
      edits: [
        {
          status: 'NOT_ADMITTED_FOR_WRITE',
          classification: 'GENERATION_CONTRADICTION:CURRENT',
        },
      ],
    });

    await expect(saveAutosaveSnapshotCanonical(snapshot(), authority)).resolves.toEqual({
      status: 'REFUSED',
      reason: 'GENERATION_CONTRADICTION',
    });
  });

  it.each([
    ['CONFLICT without retrying', { status: 'CONFLICT' }, { status: 'CONFLICT' }],
    [
      'FUTURE as a typed refusal',
      { status: 'NOT_ELIGIBLE', classification: 'FUTURE' },
      { status: 'REFUSED', reason: 'FUTURE' },
    ],
    [
      'VERIFICATION_FAILED without changing its typed meaning',
      { status: 'VERIFICATION_FAILED', reason: 'migration verify failed' },
      { status: 'VERIFICATION_FAILED', reason: 'migration verify failed' },
    ],
  ] as const)(
    'keeps a terminal migration result explicit: %s',
    async (_scenario, migration, expected) => {
      const authority = makeScriptedAuthority({
        admissions: [{ status: 'NOT_ADMITTED', classification: 'LEGACY_UNVERSIONED' }],
        migrations: [migration],
      });

      await expect(saveAutosaveSnapshotCanonical(snapshot(), authority)).resolves.toEqual(expected);
      expect(authority.loadCanonicalProjectAdmission).toHaveBeenCalledTimes(1);
      expect(authority.commitLegacyToV1Migration).toHaveBeenCalledTimes(1);
    },
  );

  it('uses one re-evaluation when migration observes benign CURRENT progression', async () => {
    const authority = makeScriptedAuthority({
      admissions: [
        { status: 'NOT_ADMITTED', classification: 'LEGACY_UNVERSIONED' },
        scriptedCurrentAdmission(),
      ],
      migrations: [{ status: 'NOT_ELIGIBLE', classification: 'CURRENT' }],
      edits: [{ status: 'COMMITTED', generation: 'saved-generation' }],
    });

    const result = await saveAutosaveSnapshotCanonical(snapshot(), authority);

    expect(result).toEqual({ status: 'SAVED', generation: 'saved-generation' });
    expect(authority.loadCanonicalProjectAdmission).toHaveBeenCalledTimes(2);
    expect(authority.commitLegacyToV1Migration).toHaveBeenCalledTimes(1);
    expect(authority.commitCanonicalProjectEdit).toHaveBeenCalledTimes(1);
  });

  it('reports a conversion that only the re-evaluation made (#480)', async () => {
    const authority = makeScriptedAuthority({
      admissions: [
        { status: 'ABSENT' },
        { status: 'NOT_ADMITTED', classification: 'LEGACY_UNVERSIONED' },
      ],
      creates: [{ status: 'CONFLICT' }],
      migrations: [{ status: 'COMMITTED', generation: 'migrated-generation' }],
    });
    const onMigrated = vi.fn();

    const result = await saveAutosaveSnapshotCanonical(snapshot(), authority, {}, onMigrated);

    expect(result).toEqual({ status: 'CONFLICT' });
    expect(onMigrated.mock.calls).toEqual([['migrated-generation']]);
  });

  it('requires CURRENT after a successful migration and refuses a second state transition', async () => {
    const authority = makeScriptedAuthority({
      admissions: [
        { status: 'NOT_ADMITTED', classification: 'LEGACY_UNVERSIONED' },
        { status: 'NOT_ADMITTED', classification: 'FUTURE' },
      ],
      migrations: [{ status: 'COMMITTED', generation: 'migrated-generation' }],
    });

    const result = await saveAutosaveSnapshotCanonical(snapshot(), authority);

    expect(result).toEqual({ status: 'REFUSED', reason: 'FUTURE' });
    expect(authority.loadCanonicalProjectAdmission).toHaveBeenCalledTimes(2);
    expect(authority.commitCanonicalProjectEdit).not.toHaveBeenCalled();
  });

  it('refuses a generation contradiction after migration before editing', async () => {
    const authority = makeScriptedAuthority({
      admissions: [
        { status: 'NOT_ADMITTED', classification: 'LEGACY_UNVERSIONED' },
        { status: 'GENERATION_CONTRADICTION', classification: 'LEGACY_UNVERSIONED' },
      ],
      migrations: [{ status: 'COMMITTED', generation: 'migrated-generation' }],
    });

    await expect(saveAutosaveSnapshotCanonical(snapshot(), authority)).resolves.toEqual({
      status: 'REFUSED',
      reason: 'GENERATION_CONTRADICTION',
    });
  });

  it('propagates a typed create verification failure without a second admission', async () => {
    const authority = makeScriptedAuthority({
      admissions: [{ status: 'ABSENT' }],
      creates: [{ status: 'VERIFICATION_FAILED', reason: 'create verify failed' }],
    });

    await expect(saveAutosaveSnapshotCanonical(snapshot(), authority)).resolves.toEqual({
      status: 'VERIFICATION_FAILED',
      reason: 'create verify failed',
    });
    expect(authority.loadCanonicalProjectAdmission).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['MALFORMED', 'MALFORMED'],
    ['FUTURE', 'FUTURE'],
    ['SUPPORTED_OLDER', 'SUPPORTED_OLDER'],
    ['UNSUPPORTED_OLDER', 'UNSUPPORTED_OLDER'],
  ] as const)('refuses an initially non-admitted %s source', (classification, reason) => {
    const authority = makeScriptedAuthority({
      admissions: [{ status: 'NOT_ADMITTED', classification }],
    });

    return expect(saveAutosaveSnapshotCanonical(snapshot(), authority)).resolves.toEqual({
      status: 'REFUSED',
      reason,
    });
  });

  it('keeps generation contradiction, verification failure, and malformed source distinct', async () => {
    const contradictionAuthority = makeScriptedAuthority({
      admissions: [{ status: 'GENERATION_CONTRADICTION', classification: 'LEGACY_UNVERSIONED' }],
    });
    await expect(
      saveAutosaveSnapshotCanonical(snapshot(), contradictionAuthority),
    ).resolves.toEqual({
      status: 'REFUSED',
      reason: 'GENERATION_CONTRADICTION',
    });

    const verificationAuthority = makeScriptedAuthority({
      admissions: [scriptedCurrentAdmission()],
      edits: [{ status: 'VERIFICATION_FAILED', reason: 'round-trip failed' }],
    });
    await expect(saveAutosaveSnapshotCanonical(snapshot(), verificationAuthority)).resolves.toEqual(
      {
        status: 'VERIFICATION_FAILED',
        reason: 'round-trip failed',
      },
    );

    const malformedAuthority = makeScriptedAuthority({
      admissions: [scriptedCurrentAdmission()],
      edits: [{ status: 'MALFORMED_SOURCE', reason: 'invalid carrier' }],
    });
    await expect(saveAutosaveSnapshotCanonical(snapshot(), malformedAuthority)).resolves.toEqual({
      status: 'MALFORMED_SOURCE',
      reason: 'invalid carrier',
    });
  });

  it.each([
    ['FUTURE', { data: { schemaVersion: 999, ...legacyRecordPayload() } }],
    ['UNSUPPORTED_OLDER', { data: { schemaVersion: 0, ...legacyRecordPayload() } }],
    ['MALFORMED', 'not an object at all'],
  ] as const)('fails closed with REFUSED %s and writes nothing', async (reason, seeded) => {
    const authority = new IdbProjectCanonicalAuthority();
    await seedProjectRecord(authority, seeded);

    const result = await saveAutosaveSnapshotCanonical(snapshot(), authority);

    expect(result).toEqual({ status: 'REFUSED', reason });
    expect(await readProjectRecord(authority)).toEqual(seeded);
    const store = await (authority as unknown as StoreWithObjectStoreAccess).getObjectStore(
      APP_DATA_STORE,
      'readonly',
    );
    const generation = await new Promise((resolve, reject) => {
      const request = store.get('__idb_project_canonical_generation_v1__');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    expect(generation).toBeUndefined();
  });
});

describe('saveAutosaveSnapshotCanonical replacement (#553 a10)', () => {
  const predecessorA = {
    schemaVersion: 1,
    title: 'Project A',
    futureWidget: { opaque: 'A-only' },
    characters: { ids: ['a1'], entities: { a1: { id: 'a1', name: 'A-Char', aOnly: true } } },
    worlds: { ids: [], entities: {} },
  };

  async function storedProject(authority: IdbProjectCanonicalAuthority) {
    const admission = await authority.loadCanonicalProjectAdmission();
    if (admission.status !== 'CURRENT') throw new Error('expected CURRENT');
    return { raw: admission.currentRaw, generation: admission.generation };
  }

  it('an ordinary edit keeps the predecessor’s opaque data (owned overlay)', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    await seedProjectRecord(authority, { data: predecessorA });

    const result = await saveAutosaveSnapshotCanonical(snapshot({ title: 'A edited' }), authority);

    expect(result.status).toBe('SAVED');
    expect((await storedProject(authority)).raw).toContain('A-only');
  });

  it('a replacement (reset/import/restore B) writes B as a fresh document with nothing of A', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    await seedProjectRecord(authority, { data: predecessorA });

    const result = await saveAutosaveSnapshotCanonical(
      snapshot({ title: 'Restored B' }),
      authority,
      {
        replacement: true,
      },
    );

    expect(result.status).toBe('SAVED');
    const { raw, generation } = await storedProject(authority);
    expect(raw).not.toContain('A-only');
    expect(raw).not.toContain('aOnly');
    expect(raw).not.toContain('Project A');
    expect(JSON.parse(raw)).toEqual(
      JSON.parse(buildInitialCanonicalRaw(snapshot({ title: 'Restored B' }))),
    );
    expect(result.status === 'SAVED' && result.generation).toBe(generation);
    expect(Object.keys((await readProjectRecord(authority)) as object)).toEqual(['data']);
  });

  it('a restored replacement keeps the snapshot carrier’s own data and applies the editor edit', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    await seedProjectRecord(authority, { data: predecessorA });
    const carrier = JSON.stringify({
      schemaVersion: 1,
      id: 'default',
      title: 'Snapshot B',
      snapshotOnly: { kept: true },
      characters: { ids: [], entities: {} },
      worlds: { ids: [], entities: {} },
    });

    const result = await saveAutosaveSnapshotCanonical(
      snapshot({
        title: 'Snapshot B, edited',
        characters: { ids: [], entities: {} },
        worlds: { ids: [], entities: {} },
      }),
      authority,
      { replacement: true, replacementRaw: carrier },
    );

    expect(result.status).toBe('SAVED');
    const { raw } = await storedProject(authority);
    expect(JSON.parse(raw)).toMatchObject({
      title: 'Snapshot B, edited',
      snapshotOnly: { kept: true },
    });
    expect(raw).not.toContain('A-only');
  });

  it('an import into an empty profile keeps the data this version does not know', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    const imported = snapshot({
      title: 'Imported',
      characters: { ids: [], entities: {} },
      worlds: { ids: [], entities: {} },
    });
    const carrier = JSON.stringify({
      ...JSON.parse(buildInitialCanonicalRaw(imported)),
      futureOnly: { kept: true },
    });

    const result = await saveAutosaveSnapshotCanonical(imported, authority, {
      replacement: true,
      replacementRaw: carrier,
    });

    expect(result.status).toBe('CREATED');
    expect(JSON.parse((await storedProject(authority)).raw)).toMatchObject({
      title: 'Imported',
      futureOnly: { kept: true },
    });
  });

  it('fails closed when the restore carrier cannot take the editor edit', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    await seedProjectRecord(authority, { data: predecessorA });
    const before = await readProjectRecord(authority);

    const result = await saveAutosaveSnapshotCanonical(snapshot({ title: 'B' }), authority, {
      replacement: true,
      replacementRaw: '{"title":',
    });

    expect(result.status).toBe('VERIFICATION_FAILED');
    expect(await readProjectRecord(authority)).toEqual(before);
  });

  it('a replacement over a legacy record migrates, then replaces without the legacy opaque field', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    await seedProjectRecord(authority, { data: legacyRecordPayload() });

    const result = await saveAutosaveSnapshotCanonical(snapshot({ title: 'B' }), authority, {
      replacement: true,
    });

    expect(result.status).toBe('MIGRATED_AND_SAVED');
    expect((await storedProject(authority)).raw).not.toContain('Core-unmodeled');
  });

  it('refuses a replacement against a moved generation and leaves the record untouched', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    await seedProjectRecord(authority, { data: predecessorA });
    const before = await readProjectRecord(authority);

    const result = await authority.commitCanonicalProjectReplacement({
      expectedGeneration: 'not-the-current-generation' as never,
      currentRaw: buildInitialCanonicalRaw(snapshot({ title: 'B' })),
    });

    expect(result.status).toBe('CONFLICT');
    expect(await readProjectRecord(authority)).toEqual(before);
  });

  it('refuses a replacement document that is not a valid CURRENT project, writing nothing', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    await seedProjectRecord(authority, { data: predecessorA });
    const before = await readProjectRecord(authority);
    const { generation } = await storedProject(authority);

    const result = await authority.commitCanonicalProjectReplacement({
      expectedGeneration: generation,
      currentRaw: JSON.stringify({ title: 'no schema' }),
    });

    expect(result.status).toBe('MALFORMED_SOURCE');
    expect(await readProjectRecord(authority)).toEqual(before);
  });
});

// QNBS-v3 (#480): `baseline` is the stored project a tab knows; two calls with their own baselines are two tabs.
describe('saveAutosaveSnapshotCanonical with a baseline', () => {
  const save = (authority: IdbProjectCanonicalAuthority, title: string, baseline: string) =>
    saveAutosaveSnapshotCanonical(snapshot({ title }), authority, { baseline });
  const storedTitle = async (authority: IdbProjectCanonicalAuthority) => {
    const { decodedRaw } = await authority.loadCanonicalProjectEgress();
    return decodedRaw === null ? null : (JSON.parse(decodedRaw) as { title: string }).title;
  };
  const generationOf = (result: CanonicalAutosaveResult): string => {
    if (!('generation' in result)) throw new Error(`not saved: ${result.status}`);
    return result.generation;
  };

  it('lets one tab save again and again', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    let baseline = generationOf(await save(authority, 'One', 'ABSENT'));
    baseline = generationOf(await save(authority, 'Two', baseline));
    generationOf(await save(authority, 'Three', baseline));
    expect(await storedTitle(authority)).toBe('Three');
  });

  it('refuses a tab that loaded an older project and leaves the newer one untouched', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    const loadedByBoth = generationOf(await save(authority, 'Old', 'ABSENT'));
    await save(authority, 'Newer', loadedByBoth);
    expect(await save(authority, 'Outdated', loadedByBoth)).toEqual({ status: 'OUTDATED' });
    const replacement = await saveAutosaveSnapshotCanonical(
      snapshot({ title: 'Imported' }),
      authority,
      { baseline: loadedByBoth, replacement: true },
    );
    expect(replacement).toEqual({ status: 'OUTDATED' });
    expect(await storedTitle(authority)).toBe('Newer');
  });

  it('refuses a second new tab after the first one created the project', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    await save(authority, 'First', 'ABSENT');
    expect(await save(authority, 'Second', 'ABSENT')).toEqual({ status: 'OUTDATED' });
    expect(await storedTitle(authority)).toBe('First');
  });

  it('does not bring back a project that another tab deleted', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    expect(await save(authority, 'Deleted', 'known-before')).toEqual({ status: 'OUTDATED' });
    expect(await storedTitle(authority)).toBeNull();
  });

  it('migrates and saves an older project format, but not over another tab', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    await seedProjectRecord(authority, { data: legacyRecordPayload() });
    expect(await save(authority, 'Outdated', 'another-version')).toEqual({ status: 'OUTDATED' });
    const { decodedRaw } = await authority.loadCanonicalProjectEgress();
    const loaded = computeProjectSourceGeneration(decodedRaw ?? '');
    const migrated = await save(authority, 'Migrated', loaded);
    expect(migrated.status).toBe('MIGRATED_AND_SAVED');
    expect((await save(authority, 'Next', generationOf(migrated))).status).toBe('SAVED');
  });

  it('does not convert an older format that another tab saved after the first look', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    await seedProjectRecord(authority, { data: legacyRecordPayload() });
    const { decodedRaw } = await authority.loadCanonicalProjectEgress();
    const loaded = computeProjectSourceGeneration(decodedRaw ?? '');
    const readAdmission = authority.loadCanonicalProjectAdmission.bind(authority);
    vi.spyOn(authority, 'loadCanonicalProjectAdmission').mockImplementationOnce(async () => {
      const admission = await readAdmission();
      await seedProjectRecord(authority, { data: { ...legacyRecordPayload(), title: 'Newer' } });
      return admission;
    });
    expect(await save(authority, 'Outdated', loaded)).toEqual({ status: 'OUTDATED' });
    expect(await storedTitle(authority)).toBe('Newer');
  });

  it('reports its own conversion even when saving the edit fails afterwards', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    await seedProjectRecord(authority, { data: legacyRecordPayload() });
    const { decodedRaw } = await authority.loadCanonicalProjectEgress();
    let baseline = computeProjectSourceGeneration(decodedRaw ?? '');
    vi.spyOn(authority, 'commitCanonicalProjectEdit').mockRejectedValueOnce(new Error('disk full'));
    const failing = saveAutosaveSnapshotCanonical(
      snapshot({ title: 'Edited' }),
      authority,
      { baseline },
      (generation) => {
        baseline = generation;
      },
    );
    await expect(failing).rejects.toThrow('disk full');
    expect((await save(authority, 'Edited', baseline)).status).toBe('SAVED');
  });

  it('keeps saving after a restore whose text is formatted differently', async () => {
    const authority = new IdbProjectCanonicalAuthority();
    const baseline = generationOf(await save(authority, 'Before', 'ABSENT'));
    const restored = snapshot({ title: 'Restored' });
    const replacementRaw = JSON.stringify(JSON.parse(buildInitialCanonicalRaw(restored)), null, 2);
    const result = await saveAutosaveSnapshotCanonical(restored, authority, {
      baseline,
      replacement: true,
      replacementRaw,
    });
    expect((await save(authority, 'After', generationOf(result))).status).toBe('SAVED');
  });
});

// The version noted at startup and the one the canonical authority reads are computed separately, so both must agree on the same record (#480).
describe('baselineOfStoredProject', () => {
  it('claims nothing about a record that cannot be written as text', () => {
    const data: Record<string, unknown> = {};
    data['self'] = data;
    expect(baselineOfStoredProject({ data })).toBeNull();
  });

  it.each([
    ['a current project', 'SAVED', JSON.parse(buildInitialCanonicalRaw(snapshot())) as unknown],
    ['an older project format', 'MIGRATED_AND_SAVED', legacyRecordPayload()],
  ])('matches the canonical read for %s, before and after a save', async (_case, status, data) => {
    const authority = new IdbProjectCanonicalAuthority();
    await seedProjectRecord(authority, { data });
    const expectAgreement = async () => {
      let loaded: string | null = null;
      await new IdbProjectStore().loadState((record) => {
        loaded = baselineOfStoredProject(record);
      });
      const { decodedRaw } = await authority.loadCanonicalProjectEgress();
      expect(loaded).toBe(computeProjectSourceGeneration(decodedRaw ?? ''));
      return loaded;
    };
    await expectAgreement();
    const saved = await saveAutosaveSnapshotCanonical(snapshot({ title: 'Edited' }), authority);
    expect(saved).toEqual({ status, generation: await expectAgreement() });
  });
});

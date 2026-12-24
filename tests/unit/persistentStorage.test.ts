import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  _resetForTest,
  getStorageProtection,
  protectStorageQuietly,
  requestStorageProtection,
  subscribeStorageProtection,
} from '../../services/persistentStorage';

const h = vi.hoisted(() => ({ tauri: false }));
vi.mock('../../services/tauriRuntime', () => ({ isTauriRuntime: () => h.tauri }));

const persist = vi.fn<() => Promise<boolean>>();
const persisted = vi.fn<() => Promise<boolean>>();
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function browser(userAgent: string, storage: unknown = { persist, persisted }): void {
  vi.stubGlobal('navigator', { userAgent, storage });
}

describe('persistent storage', () => {
  beforeEach(() => {
    _resetForTest();
    h.tauri = false;
    persist.mockReset().mockResolvedValue(true);
    persisted.mockReset().mockResolvedValue(false);
    browser('Mozilla/5.0 Chrome/140.0 Safari/537.36');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('reports what the browser answers', async () => {
    expect(await getStorageProtection()).toBe('atRisk');
    expect(await requestStorageProtection()).toBe('protected');
    persist.mockResolvedValue(false);
    expect(await requestStorageProtection()).toBe('atRisk');
  });

  it.each([
    ['there is no storage manager', null],
    ['the browser cannot persist', { estimate: vi.fn() }],
  ])('is unsupported when %s', async (_case, storage) => {
    browser('Chrome/140.0', storage);
    expect(await getStorageProtection()).toBe('unsupported');
    expect(await requestStorageProtection()).toBe('unsupported');
  });

  it('is unsupported in the desktop app and when the browser throws', async () => {
    h.tauri = true;
    expect(await requestStorageProtection()).toBe('unsupported');
    expect(persist).not.toHaveBeenCalled();
    h.tauri = false;
    persisted.mockRejectedValue(new TypeError('opaque origin'));
    expect(await getStorageProtection()).toBe('unsupported');
  });

  it('asks quietly once per page', async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeStorageProtection(listener);
    protectStorageQuietly();
    protectStorageQuietly();
    await settle();
    unsubscribe();
    expect(persist).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls).toEqual([['protected']]);
  });

  it('does not ask again when the storage is already protected', async () => {
    persisted.mockResolvedValue(true);
    protectStorageQuietly();
    await settle();
    expect(persist).not.toHaveBeenCalled();
  });

  it('leaves the question to the button in Firefox, which would show it while typing', async () => {
    browser('Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0');
    protectStorageQuietly();
    await settle();
    expect(persist).not.toHaveBeenCalled();
    expect(await requestStorageProtection()).toBe('protected');
  });
});

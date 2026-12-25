import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const steps: string[] = [];
  const step = (name: string) =>
    vi.fn(async (): Promise<void> => {
      steps.push(name);
    });
  return {
    steps,
    save: step('save'),
    download: step('download'),
    install: step('install'),
    relaunch: step('restart'),
    quit: step('quit'),
    check: vi.fn(),
  };
});
vi.mock('../../../app/persistedStateFlush', () => ({ flushPersistedState: mocks.save }));
const store = vi.hoisted(() => ({ current: { getState: () => ({}) } as object | null }));
vi.mock('../../../app/storeRef', () => ({ appStoreRef: store }));
vi.mock('../../../services/desktopPlatform', () => ({
  desktopPlatform: {
    updater: { check: mocks.check, relaunch: mocks.relaunch },
    lifecycle: { quit: mocks.quit },
  },
}));

import {
  forgetInstallForTests,
  installUpdate,
  isInstalling,
  quitAfterUpdate,
  resultOfInstall,
} from '../../../services/desktop/installUpdate';

const full = new Error('disk full');
const refused = 'Command plugin:process|restart not allowed by ACL';
const failSave = (time: number) => {
  for (let i = 1; i < time; i++) {
    mocks.save.mockImplementationOnce(async () => {
      mocks.steps.push('save');
    });
  }
  mocks.save.mockRejectedValueOnce(full);
};

describe('installing an update', () => {
  beforeEach(() => {
    forgetInstallForTests();
    mocks.steps.length = 0;
    for (const mock of [mocks.save, mocks.install, mocks.relaunch, mocks.quit]) mock.mockClear();
    mocks.check.mockReset();
    mocks.check.mockResolvedValue({
      version: '2.0.0',
      download: mocks.download,
      install: mocks.install,
    });
  });

  it('stores everything before the download, before installing and before the restart', async () => {
    await expect(installUpdate()).resolves.toBe('installed');
    expect(mocks.steps).toEqual(['save', 'download', 'save', 'install', 'save', 'restart']);
  });

  it.each([
    [1, 'before the download', []],
    [2, 'after the download', ['save', 'download']],
  ])('installs nothing when save %i, %s, fails', async (time, _when, steps) => {
    failSave(time);
    await expect(installUpdate()).resolves.toBe('unsaved');
    expect(mocks.steps).toEqual(steps);
    // A settings page that opens just now can still say why nothing was installed.
    expect(resultOfInstall()).toBe('unsaved');
    const next = installUpdate();
    expect(resultOfInstall()).toBeNull();
    await expect(next).resolves.toBe('installed');
  });

  it('does not restart when saving fails after installing', async () => {
    failSave(3);
    await expect(installUpdate()).resolves.toBe('installedUnsaved');
    expect(mocks.relaunch).not.toHaveBeenCalled();
  });

  it('counts as installed when only the restart is refused, and never installs twice', async () => {
    mocks.relaunch.mockRejectedValueOnce(refused);
    await expect(installUpdate()).resolves.toBe('installed');
    await expect(installUpdate()).resolves.toBe('installed');
    expect(mocks.install).toHaveBeenCalledOnce();
    expect(resultOfInstall()).toBe('installed');
  });

  it('joins an installation that is still running', async () => {
    const first = installUpdate();
    expect(isInstalling()).toBe(true);
    await expect(Promise.all([first, installUpdate()])).resolves.toEqual([
      'installed',
      'installed',
    ]);
    expect(mocks.steps.filter((step) => step === 'download')).toHaveLength(1);
    expect(mocks.install).toHaveBeenCalledOnce();
    expect(isInstalling()).toBe(false);
  });

  it('passes on a failed installation and can be tried again', async () => {
    mocks.install.mockRejectedValueOnce(new Error('cancelled'));
    await expect(installUpdate()).rejects.toThrow('cancelled');
    await expect(installUpdate()).resolves.toBe('installed');
  });

  it('installs nothing while there is no project to store', async () => {
    const { current } = store;
    store.current = null;
    try {
      await expect(installUpdate()).resolves.toBe('unsaved');
    } finally {
      store.current = current;
    }
    expect(mocks.steps).toEqual([]);
  });

  it('does nothing without an update', async () => {
    mocks.check.mockResolvedValue(null);
    await expect(installUpdate()).resolves.toBeNull();
    expect(mocks.steps).toEqual([]);
  });

  it('quits only once everything is stored', async () => {
    failSave(1);
    await expect(quitAfterUpdate()).resolves.toBe('installedUnsaved');
    expect(mocks.quit).not.toHaveBeenCalled();
    await expect(quitAfterUpdate()).resolves.toBe('installed');
    expect(mocks.quit).toHaveBeenCalledOnce();
  });
});

/** QNBS-v3 (#480): two tabs share one settings record; neither may take back what the other one changed. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyOwnChanges, saveSettingsOfThisTab } from '../../app/settingsSave';
import { noteSettingsStored, resetStoredStateForTests } from '../../app/storedStateTracker';
import type { Settings } from '../../types';

const h = vi.hoisted(() => ({
  stored: null as unknown,
  loadSettings: vi.fn<() => Promise<unknown>>(),
  saveSettings: vi.fn<(settings: unknown) => Promise<void>>(),
}));
vi.mock('../../services/storageService', () => ({
  storageService: { loadSettings: h.loadSettings, saveSettings: h.saveSettings },
}));

const settings = (values: Record<string, unknown>) => values as unknown as Settings;
const LOADED = settings({ theme: 'dark', fontSize: 16, privacy: { analyticsEnabled: true } });

describe('settings of two tabs', () => {
  beforeEach(() => {
    resetStoredStateForTests();
    h.stored = LOADED;
    h.loadSettings.mockReset().mockImplementation(async () => h.stored);
    h.saveSettings.mockReset().mockImplementation(async (next) => {
      h.stored = next;
    });
  });

  it('writes nothing for a tab that changed nothing', async () => {
    noteSettingsStored(LOADED);
    h.stored = { ...LOADED, theme: 'light' };
    await saveSettingsOfThisTab(LOADED);
    expect(h.saveSettings).not.toHaveBeenCalled();
  });

  it('keeps the change of the other tab next to its own', async () => {
    noteSettingsStored(LOADED);
    h.stored = { ...LOADED, theme: 'light' };
    const mine = settings({ ...LOADED, fontSize: 20 });
    await saveSettingsOfThisTab(mine);
    expect(h.stored).toEqual({ ...LOADED, theme: 'light', fontSize: 20 });

    // The next save of the same tab still does not know the other theme and must not take it back.
    await saveSettingsOfThisTab(settings({ ...mine, fontSize: 22 }));
    expect(h.stored).toEqual({ ...LOADED, theme: 'light', fontSize: 22 });
  });

  it.each([
    ['nothing is stored yet', async () => null],
    [
      'the stored record cannot be read',
      async () => {
        throw new Error('damaged');
      },
    ],
  ])('writes everything when %s', async (_case, load) => {
    noteSettingsStored(LOADED);
    h.loadSettings.mockImplementation(load);
    await saveSettingsOfThisTab(LOADED);
    expect(h.saveSettings).toHaveBeenCalledWith(LOADED);
  });

  it('tries a failed change again with the next save', async () => {
    noteSettingsStored(LOADED);
    const mine = settings({ ...LOADED, fontSize: 20 });
    h.saveSettings.mockRejectedValueOnce(new Error('disk full'));
    await expect(saveSettingsOfThisTab(mine)).rejects.toThrow('disk full');
    await saveSettingsOfThisTab(mine);
    expect(h.stored).toEqual(mine);
  });

  it('does not let two saves read before either has written', async () => {
    noteSettingsStored(LOADED);
    await Promise.all([
      saveSettingsOfThisTab(settings({ ...LOADED, fontSize: 20 })),
      navigator.locks.request('worldscript-settings-save', async () => {
        const read = (await h.loadSettings()) as object;
        await h.saveSettings({ ...read, theme: 'light' });
      }),
    ]);
    expect(h.stored).toEqual({ ...LOADED, theme: 'light', fontSize: 20 });
  });

  it('takes over a removed entry and treats equal values as unchanged', () => {
    const { theme: _theme, ...withoutTheme } = LOADED as unknown as Record<string, unknown>;
    const mine = settings({ ...withoutTheme, privacy: { analyticsEnabled: true } });
    const stored = settings({ ...LOADED, privacy: { analyticsEnabled: false } });
    expect(applyOwnChanges(LOADED, mine, stored)).toEqual({
      fontSize: 16,
      privacy: { analyticsEnabled: false },
    });
  });
});

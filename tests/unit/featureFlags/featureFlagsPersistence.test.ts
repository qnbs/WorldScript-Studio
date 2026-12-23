import { configureStore } from '@reduxjs/toolkit';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => ({ loadFeatureFlags: vi.fn(), saveFeatureFlags: vi.fn() }));
vi.mock('../../../features/featureFlags/featureFlagsStorage', () => storage);

/** The slice reads the stored flags once, while it loads. */
async function loadSlice(stored: string | null) {
  vi.resetModules();
  storage.loadFeatureFlags.mockReturnValue(stored);
  const slice = await import('../../../features/featureFlags/featureFlagsSlice');
  const store = configureStore({
    reducer: { featureFlags: slice.default },
    middleware: (defaults) => defaults().concat(slice.featureFlagsPersistenceMiddleware),
  });
  return { slice, store, flags: () => store.getState().featureFlags };
}

describe('feature flags in storage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('applies the stored choices and fills in flags added since', async () => {
    const { slice, flags } = await loadSlice('{"enableMindMaps":false,"enableProForge":true}');
    expect(flags()).toEqual({
      ...slice.defaultFeatureFlagsState,
      enableMindMaps: false,
      enableProForge: true,
    });
  });

  it.each([null, '', '{"enableMindMaps":'])('starts with the defaults for %j', async (stored) => {
    const { slice, flags } = await loadSlice(stored);
    expect(flags()).toEqual(slice.defaultFeatureFlagsState);
  });

  it('stores the whole state after a flag changed', async () => {
    const { slice, store, flags } = await loadSlice(null);
    store.dispatch(slice.featureFlagsActions.setEnableMindMaps(false));
    expect(storage.saveFeatureFlags).toHaveBeenCalledExactlyOnceWith(flags());
    expect(flags().enableMindMaps).toBe(false);
  });

  it('stores nothing for other actions', async () => {
    const { store } = await loadSlice(null);
    storage.saveFeatureFlags.mockClear();
    store.dispatch({ type: 'settings/setTheme', payload: 'dark' });
    store.dispatch({ type: 'other/featureFlags/' });
    expect(storage.saveFeatureFlags).not.toHaveBeenCalled();
  });

  it.each([
    ['selectEnableAdaptiveAiEngine', 'enableAdaptiveAiEngine'],
    ['selectEnableWorkerBusV2', 'enableWorkerBusV2'],
    ['selectEnableRustCompute', 'enableRustCompute'],
    ['selectEnableGlobalCopilot', 'enableGlobalCopilot'],
    ['selectEnableLocalFirstSync', 'enableLocalFirstSync'],
    ['selectEnableBrowserOllama', 'enableBrowserOllama'],
  ] as const)('%s reads its own flag', async (selector, flag) => {
    const { slice } = await loadSlice(null);
    const off = Object.fromEntries(
      Object.keys(slice.defaultFeatureFlagsState).map((key) => [key, false]),
    ) as unknown as typeof slice.defaultFeatureFlagsState;
    expect(slice[selector]({ featureFlags: { ...off, [flag]: true } })).toBe(true);
    expect(slice[selector]({ featureFlags: off })).toBe(false);
  });
});

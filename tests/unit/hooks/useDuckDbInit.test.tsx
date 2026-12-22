/** useDuckDb initialization against a real store, so the status change it dispatches re-runs its own effects. */
import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook, waitFor } from '@testing-library/react';
import { type ReactNode, StrictMode } from 'react';
import { Provider } from 'react-redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { client } = vi.hoisted(() => ({
  client: { init: vi.fn(), exec: vi.fn(), query: vi.fn(), setOpfsFallbackHandler: vi.fn() },
}));
// The shipped build keeps DuckDB off (#716); these cases cover the start for a build that turns it on.
vi.mock('../../../services/duckdb/duckdbAvailability', () => ({
  DUCKDB_ANALYTICS_AVAILABLE: true,
}));
vi.mock('../../../services/duckdb/duckdbClient', () => ({ duckdbClient: client }));

import analyticsReducer from '../../../features/analytics/analyticsSlice';
import featureFlagsReducer, {
  featureFlagsActions,
} from '../../../features/featureFlags/featureFlagsSlice';
import { useDuckDb } from '../../../hooks/useDuckDb';

function setup() {
  const store = configureStore({
    reducer: { analytics: analyticsReducer, featureFlags: featureFlagsReducer },
  });
  store.dispatch(featureFlagsActions.setEnableDuckDbAnalytics(true));
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );
  const status = () => store.getState().analytics.duckDbStatus;
  return { store, wrapper, status };
}

/** An init that finishes only when told to, and records the signal it was given. */
function pendingInit() {
  let finish!: () => void;
  const signals: AbortSignal[] = [];
  client.init.mockImplementation((signal: AbortSignal) => {
    signals.push(signal);
    return new Promise((resolve) => {
      finish = () => resolve({ ok: true });
    });
  });
  return { signals, finish: () => finish() };
}

describe('useDuckDb initialization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client.init.mockResolvedValue({ ok: true });
    client.exec.mockResolvedValue({ ok: true });
  });

  it('becomes ready although its own status change re-renders the hook', async () => {
    const init = pendingInit();
    const { wrapper, status } = setup();
    const { result } = renderHook(() => useDuckDb(), { wrapper });
    await waitFor(() => expect(status()).toBe('initializing'));
    await act(async () => init.finish());
    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(init.signals).toHaveLength(1);
    expect(init.signals[0]?.aborted).toBe(false);
  });

  it('becomes ready in StrictMode, where effects run twice', async () => {
    const { wrapper: Outer } = setup();
    const { result } = renderHook(() => useDuckDb(), {
      wrapper: ({ children }) => (
        <StrictMode>
          <Outer>{children}</Outer>
        </StrictMode>
      ),
    });
    await waitFor(() => expect(result.current.isReady).toBe(true));
  });

  it('gives an unfinished start back on unmount, so the next view can start it', async () => {
    const init = pendingInit();
    const { wrapper, status } = setup();
    const first = renderHook(() => useDuckDb(), { wrapper });
    await waitFor(() => expect(status()).toBe('initializing'));
    first.unmount();
    expect(init.signals[0]?.aborted).toBe(true);
    expect(status()).toBe('idle');

    client.init.mockResolvedValue({ ok: true });
    const second = renderHook(() => useDuckDb(), { wrapper });
    await waitFor(() => expect(second.result.current.isReady).toBe(true));
  });

  it('keeps reporting the storage mode after the view closes, until the feature is turned off', async () => {
    let report: ((reason: string) => void) | null = null;
    client.setOpfsFallbackHandler.mockImplementation((cb) => {
      report = cb;
    });
    const { store, wrapper } = setup();
    const first = renderHook(() => useDuckDb(), { wrapper });
    await waitFor(() => expect(first.result.current.isReady).toBe(true));
    first.unmount();
    act(() => report?.('unavailable'));
    expect(store.getState().analytics.duckDbPersistenceMode).toBe('memory');

    renderHook(() => useDuckDb(), { wrapper });
    act(() => {
      store.dispatch(featureFlagsActions.setEnableDuckDbAnalytics(false));
    });
    expect(report).toBeNull();

    act(() => {
      store.dispatch(featureFlagsActions.setEnableDuckDbAnalytics(true));
    });
    expect(report).toBeInstanceOf(Function);
  });

  it('leaves no timeout running after a finished start', async () => {
    // Only timeouts: the logger stores its entries through setImmediate in the fake IndexedDB.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { wrapper, status } = setup();
      renderHook(() => useDuckDb(), { wrapper });
      await act(async () => vi.advanceTimersByTimeAsync(0));
      expect(status()).toBe('ready');
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

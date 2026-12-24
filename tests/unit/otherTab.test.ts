import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  dismissOpenElsewhere,
  isOpenElsewhere,
  SETTLE_MS,
  subscribeOpenElsewhere,
  watchOtherTab,
} from '../../app/otherTab';

const h = vi.hoisted(() => ({ tauri: false }));
vi.mock('../../services/tauriRuntime', () => ({ isTauriRuntime: () => h.tauri }));

const openTabs: (() => void)[] = [];

/** Another tab: holds the lock until it is closed. */
function openFirstTab(): () => void {
  let close: () => void = () => undefined;
  void navigator.locks.request(
    'worldscript-first-tab',
    () =>
      new Promise<void>((resolve) => {
        close = resolve;
      }),
  );
  openTabs.push(() => close());
  return () => close();
}

describe('another open tab', () => {
  const stops: (() => void)[] = [];
  const watch = () => stops.push(watchOtherTab());

  beforeEach(() => {
    h.tauri = false;
    vi.useFakeTimers();
  });
  afterEach(async () => {
    for (const stop of [...stops.splice(0), ...openTabs.splice(0)]) stop();
    await vi.advanceTimersByTimeAsync(SETTLE_MS * 2);
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('says nothing in the only tab', async () => {
    watch();
    await vi.advanceTimersByTimeAsync(SETTLE_MS * 2);
    expect(isOpenElsewhere()).toBe(false);
  });

  it('is told in the later tab until the first one is closed', async () => {
    const closeFirst = openFirstTab();
    const listener = vi.fn();
    const unsubscribe = subscribeOpenElsewhere(listener);
    watch();
    await vi.advanceTimersByTimeAsync(SETTLE_MS - 1);
    expect(isOpenElsewhere()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(isOpenElsewhere()).toBe(true);

    closeFirst();
    await vi.advanceTimersByTimeAsync(0);
    expect(isOpenElsewhere()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it('stays away after it was dismissed', async () => {
    openFirstTab();
    watch();
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    expect(isOpenElsewhere()).toBe(true);
    dismissOpenElsewhere();
    await vi.advanceTimersByTimeAsync(SETTLE_MS * 4);
    expect(isOpenElsewhere()).toBe(false);
  });

  it('does not take the page that a reload replaces for a second tab', async () => {
    const closeOldPage = openFirstTab();
    watch();
    await vi.advanceTimersByTimeAsync(SETTLE_MS / 2);
    closeOldPage();
    await vi.advanceTimersByTimeAsync(SETTLE_MS * 2);
    expect(isOpenElsewhere()).toBe(false);
  });

  it('claims nothing when the browser refuses the lock', async () => {
    vi.spyOn(navigator.locks, 'request').mockRejectedValue(new DOMException('no', 'SecurityError'));
    watch();
    await vi.advanceTimersByTimeAsync(SETTLE_MS * 2);
    expect(isOpenElsewhere()).toBe(false);
  });

  it('does not ask in the desktop app', () => {
    h.tauri = true;
    const request = vi.spyOn(navigator.locks, 'request');
    watch();
    expect(request).not.toHaveBeenCalled();
  });
});

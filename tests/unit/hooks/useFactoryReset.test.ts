import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const wipeAllAppData = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../../../services/factoryResetService', () => ({ wipeAllAppData }));

import { useFactoryReset } from '../../../hooks/useFactoryReset';

const options = { t: (key: string) => key, setBusy: vi.fn(), setError: vi.fn() };
const reset = () => renderHook(() => useFactoryReset(options)).result.current();

describe('useFactoryReset', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.unstubAllGlobals());

  // The browser answers at once; the desktop app replaces confirm() and answers with a promise.
  it.each([
    ['browser', false],
    ['desktop app', Promise.resolve(false)],
  ])('deletes nothing after a no in the %s', async (_where, answer) => {
    vi.stubGlobal('confirm', () => answer);
    await reset();
    expect(wipeAllAppData).not.toHaveBeenCalled();
  });

  it.each([
    ['browser', true],
    ['desktop app', Promise.resolve(true)],
  ])('deletes after a yes in the %s', async (_where, answer) => {
    vi.stubGlobal('confirm', () => answer);
    await reset();
    expect(wipeAllAppData).toHaveBeenCalledOnce();
  });
});

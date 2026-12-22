/** Tests for services/voice/dictationProblem.ts (#1474, #1475). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../services/i18n/staticTranslate', () => ({
  getStaticTranslation: vi.fn(async (key: string) => `translated ${key}`),
}));

import { appStoreRef } from '../../../app/storeRef';
import {
  problemFromCode,
  problemFromError,
  reportDictationProblem,
} from '../../../services/voice/dictationProblem';

describe('problemFromError', () => {
  it.each([
    [new DOMException('x', 'NotAllowedError'), 'denied'],
    [new DOMException('x', 'NotSupportedError'), 'recording'],
    [
      new Error('Microphone access denied: x', { cause: new DOMException('x', 'NotFoundError') }),
      'noMicrophone',
    ],
    [new Error('Speech recognition error: network', { cause: 'network' }), 'network'],
    [new Error('something else'), 'failed'],
    [undefined, 'failed'],
  ])('case %#', (error, expected) => {
    expect(problemFromError(error)).toBe(expected);
  });

  it('an unknown code is a general failure', () => {
    expect(problemFromCode('bad-grammar')).toBe('failed');
  });
});

describe('reportDictationProblem', () => {
  const dispatch = vi.fn();
  let visible: { id: string }[] = [];
  beforeEach(() => {
    dispatch.mockClear();
    visible = [];
    appStoreRef.current = {
      getState: () => ({ status: { notifications: visible } }),
      dispatch,
    } as unknown as typeof appStoreRef.current;
  });
  afterEach(() => {
    appStoreRef.current = null;
  });

  it('shows the translated reason', async () => {
    await reportDictationProblem('denied');
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: {
          id: 'dictation-denied',
          type: 'error',
          title: 'translated common.dictation.error.denied',
        },
      }),
    );
  });

  it('adds nothing while the same message is still visible', async () => {
    visible = [{ id: 'dictation-denied' }];
    await reportDictationProblem('denied');
    expect(dispatch).not.toHaveBeenCalled();
    await reportDictationProblem('network');
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
});

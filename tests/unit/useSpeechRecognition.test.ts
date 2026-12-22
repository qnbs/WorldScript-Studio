import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appStoreRef } from '../../app/storeRef';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';
import { setActiveAiMode } from '../../services/ai/aiModeService';
import { registerWebSpeechConsentPrompt } from '../../services/voice/webSpeechConsent';

vi.mock('../../services/i18n/staticTranslate', () => ({
  getStaticTranslation: vi.fn(async (key: string) => key),
}));

beforeEach(() => {
  // jsdom has no SpeechRecognition — ensure it's absent
  delete (window as { SpeechRecognition?: unknown }).SpeechRecognition;
  delete (window as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useSpeechRecognition (no browser API available)', () => {
  it('returns correct initial state', () => {
    const { result } = renderHook(() => useSpeechRecognition());
    expect(result.current.isListening).toBe(false);
    expect(result.current.transcript).toBe('');
    expect(result.current.micError).toBeNull();
    expect(result.current.isSupported).toBe(false);
  });

  it('startListening is a no-op when SpeechRecognition is unavailable', () => {
    const { result } = renderHook(() => useSpeechRecognition());
    act(() => {
      result.current.startListening();
    });
    expect(result.current.isListening).toBe(false);
    expect(result.current.micError).toBeNull();
  });

  it('stopListening is a no-op when not listening', () => {
    const { result } = renderHook(() => useSpeechRecognition());
    act(() => {
      result.current.stopListening();
    });
    expect(result.current.isListening).toBe(false);
  });

  it('toggleListening is a no-op when SpeechRecognition is unavailable', () => {
    const { result } = renderHook(() => useSpeechRecognition());
    act(() => {
      result.current.toggleListening();
    });
    expect(result.current.isListening).toBe(false);
  });

  it('setTranscript updates transcript directly', () => {
    const { result } = renderHook(() => useSpeechRecognition());
    act(() => {
      result.current.setTranscript('hello world');
    });
    expect(result.current.transcript).toBe('hello world');
  });
});

/** Installs a SpeechRecognition stand-in and returns how often recognition was started. */
function installSpeechRecognition() {
  const started = { count: 0, stops: 0, instance: {} as Record<string, unknown> };
  function speechRecognitionConstructor(this: Record<string, unknown>) {
    started.instance = this;
    this['continuous'] = false;
    this['interimResults'] = false;
    this['lang'] = '';
    this['onresult'] = null;
    this['onend'] = null;
    this['onerror'] = null;
    this['start'] = () => {
      started.count += 1;
    };
    this['stop'] = vi.fn(() => {
      started.stops += 1;
    });
  }
  (window as { SpeechRecognition?: unknown }).SpeechRecognition = speechRecognitionConstructor;
  return started;
}

/** A store reference that holds only the Web Speech consent; `grant` flips it like the dialog does. */
function consentStore(granted: boolean) {
  const voice = { webSpeechConsentGranted: granted };
  appStoreRef.current = {
    getState: () => ({ settings: { voice } }),
    dispatch: vi.fn(),
  } as unknown as typeof appStoreRef.current;
  return {
    grant: () => {
      voice.webSpeechConsentGranted = true;
    },
  };
}

type ConsentStore = ReturnType<typeof consentStore>;
type Prompt = ((store: ConsentStore) => Promise<boolean>) | undefined;

describe('useSpeechRecognition (with mocked SpeechRecognition)', () => {
  let unregister: (() => void) | null = null;
  afterEach(() => {
    unregister?.();
    unregister = null;
    appStoreRef.current = null;
  });

  /** Renders the hook with the stored consent and the consent dialog given, starts it, and reports the outcome. */
  async function start(granted: boolean, prompt: Prompt, via: 'start' | 'toggle' = 'start') {
    const started = installSpeechRecognition();
    const store = consentStore(granted);
    const ask = vi.fn(async () => (prompt ? prompt(store) : false));
    if (prompt) unregister = registerWebSpeechConsentPrompt(ask);
    const { result } = renderHook(() => useSpeechRecognition());
    await act(async () => {
      if (via === 'toggle') result.current.toggleListening();
      else await result.current.startListening();
    });
    return {
      started: started.count,
      listening: result.current.isListening,
      asked: ask.mock.calls.length,
    };
  }

  const grantInDialog: Prompt = async (store) => {
    store.grant();
    return true;
  };

  // #1261: the editor mic started Web Speech, which sends audio to the browser vendor, without any consent check.
  it.each([
    ['a stored consent starts at once', true, undefined, { started: 1, listening: true, asked: 0 }],
    [
      'without consent and no dialog nothing starts',
      false,
      undefined,
      { started: 0, listening: false, asked: 0 },
    ],
    [
      'a declined dialog starts nothing',
      false,
      async () => false,
      { started: 0, listening: false, asked: 1 },
    ],
    [
      'granting consent in the dialog starts recognition',
      false,
      grantInDialog,
      { started: 1, listening: true, asked: 1 },
    ],
    [
      'a yes that was not stored starts nothing',
      false,
      async () => true,
      { started: 0, listening: false, asked: 1 },
    ],
  ] as const)('%s', async (_name, granted, prompt, expected) => {
    expect(await start(granted, prompt)).toEqual(expected);
  });

  // The dictation control goes away, or its owner stops it (the command palette closes), while the consent dialog is open.
  it.each(['unmounts', 'is stopped'] as const)(
    'a start still waiting for consent when the control %s never starts recognition',
    async (end) => {
      const started = installSpeechRecognition();
      const store = consentStore(false);
      let answer: (granted: boolean) => void = () => {};
      unregister = registerWebSpeechConsentPrompt(
        () => new Promise<boolean>((resolve) => (answer = resolve)),
      );
      const { result, unmount } = renderHook(() => useSpeechRecognition());
      let pending: Promise<void> = Promise.resolve();
      act(() => {
        pending = result.current.startListening();
      });
      if (end === 'unmounts') unmount();
      else act(() => result.current.stopListening());
      store.grant();
      answer(true);
      await act(async () => {
        await pending;
      });
      expect(started.count).toBe(0);
      expect(result.current.isListening).toBe(false);
    },
  );

  // #1261, maintainer decision of 2026-11-13: a local-only AI mode outranks the stored consent at every editor
  // microphone (dictation button, text fields, command palette), whether it starts or toggles.
  it.each(['start', 'toggle'] as const)(
    'in a local-only AI mode the mic never starts Web Speech (%s)',
    async (via) => {
      setActiveAiMode('local');
      try {
        expect(await start(true, grantInDialog, via)).toEqual({
          started: 0,
          listening: false,
          asked: 0,
        });
      } finally {
        setActiveAiMode('hybrid');
      }
    },
  );

  it('in a local-only AI mode the mic says why it stays off', async () => {
    installSpeechRecognition();
    consentStore(true);
    setActiveAiMode('eco');
    try {
      const { result } = renderHook(() => useSpeechRecognition());
      await act(async () => {
        await result.current.startListening();
      });
      expect(result.current.micError).toBe('localOnly');
      // The editor microphones do not render micError, so the reason also goes out as a toast.
      expect(appStoreRef.current?.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'status/addNotification',
          payload: expect.objectContaining({ title: 'common.dictation.error.localOnly' }),
        }),
      );
    } finally {
      setActiveAiMode('hybrid');
    }
  });

  // #1475: every failure used to end in a fixed English text that no microphone showed.
  it.each([
    ['not-allowed', 'denied'],
    ['audio-capture', 'noMicrophone'],
    ['network', 'network'],
    ['language-not-supported', 'language'],
  ] as const)('the error %s ends the session and is shown once', async (code, problem) => {
    const started = installSpeechRecognition();
    consentStore(true);
    const { result } = renderHook(() => useSpeechRecognition());
    expect(result.current.isSupported).toBe(true);
    await act(async () => {
      await result.current.startListening();
    });
    const onerror = started.instance['onerror'] as (event: { error: string }) => void;
    await act(async () => {
      onerror({ error: code });
      onerror({ error: code });
    });
    expect(result.current.isListening).toBe(false);
    expect(result.current.micError).toBe(problem);
    const { dispatch } = appStoreRef.current as unknown as { dispatch: ReturnType<typeof vi.fn> };
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0]?.[0].payload.title).toBe(`common.dictation.error.${problem}`);
  });

  // #1475: macOS asks for permission after start(); the wait for speech used to run out behind that dialog.
  it('waits for speech only from the real start of the recognition', async () => {
    const started = installSpeechRecognition();
    consentStore(true);
    const { result } = renderHook(() => useSpeechRecognition());
    vi.useFakeTimers();
    try {
      await act(async () => {
        await result.current.startListening();
      });
      act(() => vi.advanceTimersByTime(60_000));
      expect(result.current.isListening).toBe(true);

      act(() => (started.instance['onstart'] as () => void)());
      act(() => vi.advanceTimersByTime(7_999));
      expect(result.current.isListening).toBe(true);
      act(() => vi.advanceTimersByTime(1));
      expect(result.current.isListening).toBe(false);
      expect(started.stops).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('recognizes in the app language, read at every start', async () => {
    const started = installSpeechRecognition();
    consentStore(true);
    const before = document.documentElement.lang;
    try {
      const { result } = renderHook(() => useSpeechRecognition());
      for (const [lang, tag] of [
        ['fr', 'fr-FR'],
        ['ja', 'ja-JP'],
      ] as const) {
        document.documentElement.lang = lang;
        await act(async () => {
          await result.current.startListening();
        });
        expect(started.instance['lang']).toBe(tag);
        act(() => result.current.stopListening());
      }
    } finally {
      document.documentElement.lang = before;
    }
  });

  // The listening flag used to follow only through an effect, so a stop right after the start missed the capture.
  it('a switch to a local-only AI mode right after the start stops the recognition', async () => {
    const started = installSpeechRecognition();
    consentStore(true);
    try {
      const { result } = renderHook(() => useSpeechRecognition());
      await act(async () => {
        await result.current.startListening();
        setActiveAiMode('eco'); // before React runs the listening effect
      });
      expect(started.count).toBe(1);
      expect(started.stops).toBe(1);
    } finally {
      setActiveAiMode('hybrid');
    }
  });

  it('a switch to a local-only AI mode stops a running recognition', async () => {
    installSpeechRecognition();
    consentStore(true);
    try {
      const { result } = renderHook(() => useSpeechRecognition());
      await act(async () => {
        await result.current.startListening();
      });
      expect(result.current.isListening).toBe(true);

      act(() => setActiveAiMode('local'));

      expect(result.current.isListening).toBe(false);
    } finally {
      setActiveAiMode('hybrid');
    }
  });

  it('the mic toggle asks for consent the same way', async () => {
    expect(await start(false, async () => false, 'toggle')).toEqual({
      started: 0,
      listening: false,
      asked: 1,
    });
  });
});

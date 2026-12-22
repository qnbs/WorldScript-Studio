/**
 * Tests for voiceCommandService.ts — engine setup and session ownership races (#1265): a dispose voids a running
 * setup, and stops or newer starts win over older ones. The mocks match voiceCommandService.test.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Mock dependencies
vi.mock('../../../../services/ai/ecoModeService', () => ({
  ecoModeService: {
    isEcoMode: vi.fn(() => false),
  },
}));

vi.mock('../../../../services/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), withContext: vi.fn() }),
}));

vi.mock('../../../../services/voice/feedbackService', () => ({
  FeedbackService: class {
    setFeedbackLevel = vi.fn();
    setMuted = vi.fn();
    setTtsEngine = vi.fn();
    cancel = vi.fn();
    error = vi.fn();
  },
}));

vi.mock('../../../../services/voice/intentEngine', () => ({
  HybridIntentEngine: class {
    initialize = vi.fn().mockResolvedValue(undefined);
  },
}));

vi.mock('../../../../services/voice/sttEngine', async (importOriginal) => ({
  // The gate throws the real refusal, so its message is the one users see.
  ConsentRequiredError: (
    await importOriginal<typeof import('../../../../services/voice/sttEngine')>()
  ).ConsentRequiredError,
  createSttEngine: vi.fn().mockResolvedValue({
    id: 'webspeech',
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    dispose: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('../../../../services/voice/ttsEngine', () => ({
  createTtsEngine: vi.fn().mockResolvedValue({
    id: 'webspeech',
    speak: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    cancel: vi.fn().mockResolvedValue(undefined),
    dispose: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('../../../../services/voice/vadEngine', () => ({
  createVadEngine: vi.fn().mockResolvedValue({
    id: 'webspeech',
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    dispose: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('../../../../services/voice/wakeWordEngine', () => ({
  createWakeWordEngine: vi.fn().mockResolvedValue({
    id: 'webspeech',
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    dispose: vi.fn().mockResolvedValue(undefined),
  }),
}));

// Mock Redux actions
vi.mock('../../../../features/voice/voiceSlice', () => ({
  appendVoiceTranscript: vi.fn(),
  reportVoiceIssue: vi.fn(),
  setActiveSttEngine: vi.fn(),
  setActiveTtsEngine: vi.fn(),
  setDictationActive: vi.fn(),
  setLastConfidence: vi.fn(),
  setMicrophonePermission: vi.fn(),
  setSttStatus: vi.fn(),
  setTtsStatus: vi.fn(),
  setVadStatus: vi.fn(),
  setVoiceError: vi.fn(),
  setVoiceMode: vi.fn(),
  setVoiceOnboardingComplete: vi.fn(),
  setVoiceTranscript: vi.fn(),
  setWakeWordStatus: vi.fn(),
}));

// The pipeline factory is mocked, so no case loads the real transformers runtime.
const { mockPipeline } = vi.hoisted(() => ({ mockPipeline: vi.fn() }));
vi.mock('@huggingface/transformers', () => ({
  pipeline: mockPipeline,
  env: { backends: { onnx: { wasm: {} } } },
}));

import { appStoreRef } from '../../../../app/storeRef';
import {
  setActiveSttEngine,
  setActiveTtsEngine,
  setMicrophonePermission,
  setSttStatus,
  setTtsStatus,
  setVadStatus,
  setVoiceError,
  setWakeWordStatus,
} from '../../../../features/voice/voiceSlice';
import { setActiveAiMode } from '../../../../services/ai/aiModeService';
import { ConsentRequiredError, createSttEngine } from '../../../../services/voice/sttEngine';
import { createTtsEngine } from '../../../../services/voice/ttsEngine';
import { createVadEngine } from '../../../../services/voice/vadEngine';
import { VoiceCommandService } from '../../../../services/voice/voiceCommandService';
import { RecoverableSttError } from '../../../../services/voice/voiceTypes';
import { createWakeWordEngine } from '../../../../services/voice/wakeWordEngine';
import { registerWebSpeechConsentPrompt } from '../../../../services/voice/webSpeechConsent';

/** initialize() asks for the microphone; each case gets its own stub instead of relying on one an earlier case left. */
function stubMicrophone() {
  Object.defineProperty(global.navigator, 'mediaDevices', {
    value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }) },
    writable: true,
    configurable: true,
  });
}

/** Keeps the next call of `fn` pending until the returned release runs. */
function holdNext(fn: ReturnType<typeof vi.fn>): () => void {
  let release: () => void = () => {};
  fn.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      release = resolve;
    }),
  );
  return () => release();
}

/** Lets pending promise callbacks run. */
const settledTick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A store reference that holds only the Web Speech consent; returns the voice settings so a test can change it. */
function storeConsent(granted: boolean) {
  const voice = { webSpeechConsentGranted: granted };
  appStoreRef.current = {
    getState: () => ({ settings: { voice } }),
    dispatch: vi.fn(),
  } as unknown as typeof appStoreRef.current;
  return voice;
}

// #1265: engine setup and session ownership; a dispose voids a setup, and stops or newer starts win over older ones.
describe('VoiceCommandService engine setup races (#1265)', () => {
  type Kind = 'listening' | 'dictation';
  const start = (service: VoiceCommandService, kind: Kind) =>
    kind === 'listening' ? service.startListening() : service.startDictation();
  let service: VoiceCommandService;
  let unregister = () => {};

  beforeEach(() => {
    vi.clearAllMocks();
    stubMicrophone();
    service = new VoiceCommandService({ enableVoiceWasm: false });
    service.setDispatch(vi.fn() as never, vi.fn() as never);
  });

  afterEach(async () => {
    // A successful listening start arms the 8-second auto-stop timer; dispose clears it so no case outlives itself.
    await service.dispose();
    unregister();
    unregister = () => {};
    setActiveAiMode('hybrid');
    appStoreRef.current = null;
  });

  /** An STT engine stand-in; Web Speech declares itself not local. */
  function sttEngine(isLocal = false) {
    return {
      id: isLocal ? 'whisper' : 'webSpeech',
      name: isLocal ? 'Whisper' : 'Web Speech API',
      isLocal,
      isAvailable: vi.fn().mockResolvedValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      start: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockResolvedValue(undefined),
      dispose: vi.fn().mockResolvedValue(undefined),
    };
  }

  /** Makes `engine` the next one the service builds. */
  function buildsNext(engine: ReturnType<typeof sttEngine>) {
    vi.mocked(createSttEngine).mockResolvedValueOnce(engine as never);
    return engine;
  }

  /** A consent dialog that answers `answer`; a grant stores the consent, as VoicePrivacyConsentModal does. Null mounts none. */
  function dialog(
    voice: { webSpeechConsentGranted: boolean },
    answer: boolean | Promise<boolean> | null,
  ) {
    const ask = vi.fn(async () => {
      const granted = await answer;
      if (granted) voice.webSpeechConsentGranted = true;
      return granted === true;
    });
    if (answer !== null) unregister = registerWebSpeechConsentPrompt(ask);
    return ask;
  }

  it('a dispose while the engines are built releases them instead of publishing them', async () => {
    storeConsent(true);
    const stale = sttEngine();
    let build: () => void = () => {};
    vi.mocked(createSttEngine).mockReturnValueOnce(
      new Promise((resolve) => {
        build = () => resolve(stale);
      }) as never,
    );

    const run = service.startListening();
    await vi.waitFor(() => expect(createSttEngine).toHaveBeenCalled());
    await service.dispose();
    build();
    await run;
    expect(stale.dispose).toHaveBeenCalled();
    expect(stale.start).not.toHaveBeenCalled();

    // The disposed service builds fresh engines at its next start instead of reusing the released ones.
    const fresh = buildsNext(sttEngine());
    await service.startListening();
    expect(fresh.start).toHaveBeenCalledTimes(1);
    expect(stale.start).not.toHaveBeenCalled();
  });

  it('a dispose while a changed engine choice is applied builds no engines for the voided setup', async () => {
    storeConsent(true);
    const old = buildsNext(sttEngine());
    await service.initialize();
    const released = holdNext(old.dispose);
    service.updateConfig({ preferredSttEngine: 'whisper' });

    const run = service.startListening();
    await vi.waitFor(() => expect(old.dispose).toHaveBeenCalled());
    await service.dispose();
    released();
    await run;

    expect(createSttEngine).toHaveBeenCalledTimes(1); // the first setup's engine only
  });

  // CodeAnt on cf80f07f: a voided setup reached initialize() later and cleared the flag of a change made meanwhile.
  it('an engine change made while a fresh setup builds survives a voided setup that finishes after it', async () => {
    storeConsent(true);
    const old = buildsNext(sttEngine());
    await service.initialize();
    const released = holdNext(old.dispose);
    service.updateConfig({ preferredSttEngine: 'whisper' });
    const voided = service.startDictation();
    await vi.waitFor(() => expect(old.dispose).toHaveBeenCalled());
    await service.dispose();
    const building = sttEngine();
    let built: () => void = () => {};
    vi.mocked(createSttEngine).mockReturnValueOnce(
      new Promise((resolve) => {
        built = () => resolve(building);
      }) as never,
    );
    const fresh = service.startDictation();
    await vi.waitFor(() => expect(createSttEngine).toHaveBeenCalledTimes(2));
    service.updateConfig({ preferredSttEngine: 'webSpeech' }); // changed while the fresh setup builds
    released();
    await voided;
    built();
    await fresh;
    await service.stopDictation();

    const next = buildsNext(sttEngine());
    await service.startDictation();

    expect(building.dispose).toHaveBeenCalled(); // the change replaced the engines built before it
    expect(next.start).toHaveBeenCalledTimes(1);
  });

  // CodeRabbit on ae7c4269: a direct-STT teardown clears the timer before its engine stop drains.
  it('a listening start waits for a draining command teardown; a stop meanwhile cancels it', async () => {
    storeConsent(true);
    const engine = buildsNext(sttEngine());
    await service.startListening();
    const drained = holdNext(engine.stop);

    const stopping = service.stopListening();
    const second = service.startListening();
    await settledTick();
    expect(engine.start).toHaveBeenCalledTimes(1);
    const stoppingAgain = service.stopListening();
    drained();
    await Promise.all([stopping, second, stoppingAgain]);

    expect(engine.start).toHaveBeenCalledTimes(1);
  });

  // CodeRabbit on ae7c4269: dispose() lets a fresh setup finish before a voided one settles.
  it('a failing release of a voided setup is not reported against the fresh session', async () => {
    storeConsent(true);
    const stale = sttEngine();
    stale.dispose.mockRejectedValue(new Error('dispose failed'));
    let build: () => void = () => {};
    vi.mocked(createSttEngine).mockReturnValueOnce(
      new Promise((resolve) => {
        build = () => resolve(stale);
      }) as never,
    );
    const first = service.startDictation();
    await vi.waitFor(() => expect(createSttEngine).toHaveBeenCalled());
    await service.dispose();
    const fresh = buildsNext(sttEngine());
    const second = service.startDictation();
    await vi.waitFor(() => expect(fresh.start).toHaveBeenCalled());
    vi.mocked(setVoiceError).mockClear();

    build();
    await Promise.all([first, second]);

    expect(stale.dispose).toHaveBeenCalled();
    expect(setVoiceError).not.toHaveBeenCalledWith('dispose failed');
  });

  // CodeRabbit on 4723a2d9 and 36522c36: the late steps of a voided setup still wrote their state over the fresh session's.
  it.each([
    ['microphone answer', 'succeed'],
    ['microphone answer', 'fail'],
    ['engine builds', 'succeed'],
    ['engine builds', 'fail'],
  ] as const)(
    'late %s of a voided setup (%s) leave the state of the fresh session alone',
    async (step, outcome) => {
      storeConsent(true);
      const microphone = step === 'microphone answer';
      const held = microphone
        ? [navigator.mediaDevices.getUserMedia]
        : [createSttEngine, createTtsEngine, createVadEngine, createWakeWordEngine];
      const late = microphone ? { getTracks: () => [] } : sttEngine();
      const settles = held.map((create) => {
        let settle: () => void = () => {};
        vi.mocked(create).mockReturnValueOnce(
          new Promise((resolve, reject) => {
            settle = () => (outcome === 'succeed' ? resolve(late) : reject(new Error('late')));
          }) as never,
        );
        return () => settle();
      });
      const first = service.startDictation();
      // The first setup's own request is the held one: each case starts from a fresh microphone stub.
      await vi.waitFor(() => expect(held.at(-1)).toHaveBeenCalledTimes(1));
      await service.dispose();
      const fresh = buildsNext(sttEngine());
      const second = service.startDictation();
      await vi.waitFor(() => expect(fresh.start).toHaveBeenCalled());
      const writes = [
        setMicrophonePermission,
        setSttStatus,
        setActiveSttEngine,
        setTtsStatus,
        setActiveTtsEngine,
        setVadStatus,
        setWakeWordStatus,
      ];
      for (const write of writes) vi.mocked(write).mockClear();

      for (const settle of settles) settle();
      await Promise.all([first, second]);

      for (const write of writes) expect(write).not.toHaveBeenCalled();
    },
  );

  it('a stop while a listening start waits for dictation to end cancels that listening start', async () => {
    storeConsent(true);
    const engine = buildsNext(sttEngine());
    await service.startDictation();
    let drained: () => void = () => {};
    engine.stop.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        drained = resolve;
      }),
    );

    const listening = service.startListening(); // takes the engine over: ends the dictation first
    await vi.waitFor(() => expect(engine.stop).toHaveBeenCalled());
    const stopping = service.stopListening();
    drained();
    await Promise.all([listening, stopping]);

    expect(engine.start).toHaveBeenCalledTimes(1); // the dictation only
  });

  it('a stop while the engine starts leaves nothing behind that blocks the next listening start', async () => {
    storeConsent(true);
    const engine = buildsNext(sttEngine());
    const started = holdNext(engine.start);

    const first = service.startListening();
    await vi.waitFor(() => expect(engine.start).toHaveBeenCalled());
    await service.stopListening();
    started();
    await first;
    // The stop ran before the engine was running, so the start ends what it began.
    expect(engine.stop).toHaveBeenCalledTimes(2);
    await service.startListening();

    expect(engine.start).toHaveBeenCalledTimes(2);
    await service.stopListening();
  });

  // #1265, deferred from #1279: an engine change released the old engines only when ending the session succeeded.
  it('a failing session end during an engine change still releases the old engines', async () => {
    storeConsent(true);
    const old = buildsNext(sttEngine());
    await service.initialize();
    old.stop.mockRejectedValueOnce(new Error('stop failed'));
    service.updateConfig({ preferredSttEngine: 'whisper' });
    const fresh = buildsNext(sttEngine());

    await service.startDictation();

    expect(old.dispose).toHaveBeenCalled();
    expect(fresh.start).toHaveBeenCalledTimes(1);
  });

  // #1265, deferred from #1279: a start after a dispose joined the setup the dispose had voided, and failed.
  it('a dictation started right after a dispose builds fresh engines instead of joining the voided setup', async () => {
    storeConsent(true);
    const stale = sttEngine();
    let build: () => void = () => {};
    vi.mocked(createSttEngine).mockReturnValueOnce(
      new Promise((resolve) => {
        build = () => resolve(stale);
      }) as never,
    );
    const first = service.startDictation();
    await vi.waitFor(() => expect(createSttEngine).toHaveBeenCalled());
    await service.dispose();
    const fresh = buildsNext(sttEngine());

    const second = service.startDictation();
    build();
    await first;
    await second;

    expect(fresh.start).toHaveBeenCalledTimes(1);
    expect(stale.start).not.toHaveBeenCalled();
    expect(stale.dispose).toHaveBeenCalled();
  });

  // CodeAnt on be0849a9: a start while a dispose was still releasing reused the engines it released.
  it('a dictation started while a dispose releases the engines builds fresh ones, which the dispose leaves alone', async () => {
    storeConsent(true);
    const old = buildsNext(sttEngine());
    await service.initialize();
    const released = holdNext(old.dispose);
    const disposing = service.dispose();
    await vi.waitFor(() => expect(old.dispose).toHaveBeenCalled());

    const fresh = buildsNext(sttEngine());
    await service.startDictation();
    released();
    await disposing;

    expect(old.start).not.toHaveBeenCalled();
    expect(fresh.start).toHaveBeenCalledTimes(1);
    expect(fresh.dispose).not.toHaveBeenCalled();
  });

  // CodeAnt on c531f3b7: dispose() cleared isDictating after its teardown, over a dictation started meanwhile.
  it('a dictation started while a dispose ends the old session keeps its state, so its stop stops the engine', async () => {
    storeConsent(true);
    const old = buildsNext(sttEngine());
    await service.startListening();
    const stopped = holdNext(old.stop);
    const disposing = service.dispose();
    const fresh = buildsNext(sttEngine());
    const dictating = service.startDictation(); // waits for the dispose's teardown of the old session
    stopped();
    await Promise.all([disposing, dictating]);

    await service.stopDictation();

    expect(fresh.start).toHaveBeenCalledTimes(1);
    expect(fresh.stop).toHaveBeenCalledTimes(1);
  });

  // CodeAnt on c531f3b7: the setup set isInitialized after adopting its engines, so a dispose in between was undone.
  it('a dispose right after a setup adopted its engines is not undone when that setup resumes', async () => {
    storeConsent(true);
    const adopted = buildsNext(sttEngine());
    const internals = service as unknown as {
      feedbackService: { setTtsEngine: ReturnType<typeof vi.fn> };
    };
    let disposing: Promise<void> = Promise.resolve();
    internals.feedbackService.setTtsEngine.mockImplementationOnce(() =>
      queueMicrotask(() => {
        disposing = service.dispose();
      }),
    );
    await service.initialize();
    await disposing;

    const fresh = buildsNext(sttEngine());
    await service.startDictation();

    expect(adopted.start).not.toHaveBeenCalled();
    expect(fresh.start).toHaveBeenCalledTimes(1);
  });

  // #1265, deferred from #1279: a start the user had stopped reported ConsentRequiredError once they declined.
  it.each(['listening', 'dictation'] as const)(
    '%s: a start stopped while the consent dialog is open ends quietly when the user then declines',
    async (kind) => {
      const voice = storeConsent(false);
      const engine = buildsNext(sttEngine());
      let answer: (granted: boolean) => void = () => {};
      const ask = dialog(
        voice,
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
      );

      const run = start(service, kind);
      await vi.waitFor(() => expect(ask).toHaveBeenCalled());
      await (kind === 'listening' ? service.stopListening() : service.stopDictation());
      answer(false);

      await expect(run).resolves.toBeUndefined();
      expect(engine.start).not.toHaveBeenCalled();
      expect(setVoiceError).not.toHaveBeenCalledWith(new ConsentRequiredError().message);
    },
  );
});

// #1265: review wave 4 on #1260 — dictation state must follow the session that really owns the engine.
describe('VoiceCommandService dictation races (#1265)', () => {
  let service: VoiceCommandService;

  beforeEach(async () => {
    vi.clearAllMocks();
    stubMicrophone();
    // The default engine mock declares no isLocal, so it counts as a cloud engine and needs the stored consent.
    storeConsent(true);
    service = new VoiceCommandService({ enableVoiceWasm: false });
    service.setDispatch(vi.fn() as never, vi.fn() as never);
    await service.initialize();
  });

  afterEach(async () => {
    await service.dispose();
    appStoreRef.current = null;
  });

  async function sttEngine() {
    const { createSttEngine } = await import('../../../../services/voice/sttEngine');
    return vi.mocked(createSttEngine).mock.results.at(-1)?.value;
  }

  it.each([
    ['NotAllowedError', 'dictation-denied'],
    ['NotFoundError', 'dictation-noMicrophone'],
  ])('a microphone that fails with %s during setup is named by the start', async (name, id) => {
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValue(new DOMException('no', name));
    const fresh = new VoiceCommandService({ enableVoiceWasm: false });
    fresh.setDispatch(vi.fn() as never, vi.fn() as never);
    await fresh.startDictation().catch(() => undefined);
    const shown = () =>
      vi.mocked(appStoreRef.current?.dispatch as never as ReturnType<typeof vi.fn>).mock.calls;
    await vi.waitFor(() => expect(shown().at(-1)?.[0].payload.id).toBe(id));
    await fresh.dispose();
  });

  it('a recoverable window error is reported without ending dictation', async () => {
    const { reportVoiceIssue, setVoiceError, setDictationActive } = await import(
      '../../../../features/voice/voiceSlice'
    );
    await service.startDictation();
    const engine = await sttEngine();
    const onError = vi.mocked(engine.start).mock.calls.at(-1)?.[1] as (error: Error) => void;
    vi.mocked(setDictationActive).mockClear();

    onError(new RecoverableSttError('A recording window was skipped'));

    expect(reportVoiceIssue).toHaveBeenCalledWith('A recording window was skipped');
    expect(setVoiceError).not.toHaveBeenCalledWith('A recording window was skipped');
    expect(setDictationActive).not.toHaveBeenCalled();
    expect(engine.stop).not.toHaveBeenCalled();
  });

  // #1474: the recorder failed two seconds into a dictation, and the app neither ended it nor said why.
  it('a final engine error ends dictation and is shown to the user', async () => {
    const { setDictationActive } = await import('../../../../features/voice/voiceSlice');
    const problems = await import('../../../../services/voice/dictationProblem');
    const report = vi.spyOn(problems, 'reportDictationProblem').mockResolvedValue();
    await service.startDictation();
    const engine = await sttEngine();
    const onError = vi.mocked(engine.start).mock.calls.at(-1)?.[1] as (error: Error) => void;

    onError(new DOMException('unsupported', 'NotSupportedError'));

    await vi.waitFor(() => expect(setDictationActive).toHaveBeenLastCalledWith(false));
    expect(engine.stop).toHaveBeenCalled();
    expect(report.mock.calls).toEqual([['recording']]);
    report.mockRestore();
  });

  it('a final engine error ends command listening, so it can be started again', async () => {
    const { setVoiceMode } = await import('../../../../features/voice/voiceSlice');
    await service.startListening();
    const engine = await sttEngine();
    const onError = vi.mocked(engine.start).mock.calls.at(-1)?.[1] as (error: Error) => void;

    onError(new Error('Speech recognition error: network', { cause: 'network' }));
    await vi.waitFor(() => expect(setVoiceMode).toHaveBeenLastCalledWith('inactive'));
    expect(engine.stop).toHaveBeenCalled();

    const starts = vi.mocked(engine.start).mock.calls.length;
    await service.startListening();
    expect(vi.mocked(engine.start).mock.calls.length).toBe(starts + 1);

    // The first session reports once more, late: the new one keeps running and no message appears over it.
    vi.mocked(engine.stop).mockClear();
    vi.mocked(setVoiceError).mockClear();
    onError(new Error('late'));
    await Promise.resolve();
    expect(setVoiceError).not.toHaveBeenCalled();
    expect(engine.stop).not.toHaveBeenCalled();
    expect(setVoiceMode).toHaveBeenLastCalledWith('listening');
  });

  it.each([
    ['dictation', () => service.startDictation(), () => service.stopDictation()],
    ['listening', () => service.startListening(), () => service.stopListening()],
  ])(
    'an error counts while %s is still ending, but not once it has ended',
    async (_name, start, stop) => {
      await start();
      const engine = await sttEngine();
      const onError = vi.mocked(engine.start).mock.calls.at(-1)?.[1] as (error: Error) => void;
      const drained = holdNext(engine.stop);
      const stopping = stop();
      await settledTick();
      vi.mocked(setVoiceError).mockClear();
      onError(new Error('last window lost'));
      expect(setVoiceError).toHaveBeenCalledTimes(1);

      drained();
      await stopping;
      onError(new Error('too late'));
      expect(setVoiceError).toHaveBeenCalledTimes(1);
    },
  );

  it('a stop issued while a start waits for the previous drain wins', async () => {
    await service.startDictation();
    const engine = await sttEngine();
    let finishDrain!: () => void;
    vi.mocked(engine.stop).mockImplementationOnce(
      () => new Promise<void>((resolve) => (finishDrain = resolve)),
    );
    const firstStop = service.stopDictation();
    const restart = service.startDictation(); // waits for the drain
    const newerStop = service.stopDictation(); // pressed after the restart
    finishDrain();
    await Promise.all([firstStop, restart, newerStop]);
    expect(engine.start).toHaveBeenCalledTimes(1);
  });

  it('a stale failed start does not roll back a newer session', async () => {
    const { setDictationActive, setVoiceError } = await import(
      '../../../../features/voice/voiceSlice'
    );
    const engine = await sttEngine();
    let failFirst!: (error: Error) => void;
    vi.mocked(engine.start).mockImplementationOnce(
      () => new Promise<void>((_, reject) => (failFirst = reject)),
    );
    const first = service.startDictation().catch(() => undefined);
    await vi.waitFor(() => expect(engine.start).toHaveBeenCalledTimes(1));
    await service.stopDictation();
    await service.startDictation(); // the newer session starts normally
    vi.mocked(setDictationActive).mockClear();

    failFirst(new Error('model failed to load'));
    await first;

    expect(setDictationActive).not.toHaveBeenCalledWith(false);
    expect(setVoiceError).not.toHaveBeenCalledWith('model failed to load');
  });

  it('concurrent command stops share one teardown', async () => {
    await service.startListening();
    const engine = await sttEngine();
    let release!: () => void;
    vi.mocked(engine.stop).mockImplementationOnce(
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    const done: string[] = [];
    const first = service.stopListening().then(() => done.push('first'));
    const second = service.stopListening().then(() => done.push('second'));
    await settledTick();
    expect(done).toEqual([]); // CodeRabbit on cf80f07f: both stops wait for the one teardown
    release();
    await Promise.all([first, second]);
    expect(engine.stop).toHaveBeenCalledTimes(1);
  });

  it('revoking Web Speech consent immediately stops an active Web Speech listening or dictation session', async () => {
    await service.startListening();
    const engine = await sttEngine();
    service.updateConfig({ webSpeechConsentGranted: false });
    await vi.waitFor(() => expect(engine.stop).toHaveBeenCalledTimes(1));

    service.updateConfig({ webSpeechConsentGranted: true });
    await service.startDictation();
    service.updateConfig({ webSpeechConsentGranted: false });
    await vi.waitFor(() => expect(engine.stop).toHaveBeenCalledTimes(2));
  });

  it('keeps a session when another setting changes while the consent value stays the same', async () => {
    service.updateConfig({ webSpeechConsentGranted: false });
    await service.startDictation();
    const engine = await sttEngine();
    service.updateConfig({ webSpeechConsentGranted: false, speechRate: 1.2 });
    await settledTick();
    expect(engine.stop).not.toHaveBeenCalled();
  });

  it('revoking Web Speech consent leaves an active local STT session running', async () => {
    vi.mocked(createSttEngine).mockResolvedValueOnce({
      id: 'whisper',
      isLocal: true,
      start: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockResolvedValue(undefined),
      dispose: vi.fn().mockResolvedValue(undefined),
    } as unknown as Awaited<ReturnType<typeof createSttEngine>>);
    const localService = new VoiceCommandService({ enableVoiceWasm: false });
    await localService.startListening();
    const engine = await vi.mocked(createSttEngine).mock.results.at(-1)?.value;
    localService.updateConfig({ webSpeechConsentGranted: false });
    await settledTick();
    expect(engine.stop).not.toHaveBeenCalled();
    await localService.dispose();
  });

  it('disabling voice immediately stops an active session and cancels TTS speech', async () => {
    await service.startListening();
    const engine = await sttEngine();
    const tts = await vi.mocked(createTtsEngine).mock.results[0]?.value;
    service.updateConfig({ enabled: false });
    await vi.waitFor(() => expect(engine.stop).toHaveBeenCalledTimes(1));
    expect(tts.cancel).toHaveBeenCalled();
  });

  it('stopping dictation while engine.start() is still pending stops the engine once start resolves', async () => {
    const engine = await sttEngine();
    let finishStart!: () => void;
    vi.mocked(engine.start).mockImplementationOnce(
      () => new Promise<void>((resolve) => (finishStart = resolve)),
    );
    const starting = service.startDictation();
    await vi.waitFor(() => expect(engine.start).toHaveBeenCalledTimes(1));
    await service.stopDictation();
    vi.mocked(engine.stop).mockClear();

    finishStart();
    await starting;
    expect(engine.stop).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['dictation', () => service.startDictation()],
    ['listening', () => service.startListening()],
  ])(
    'a late cleanup of a stopped dictation start never stops a newer %s session',
    async (_name, startNewer) => {
      const engine = await sttEngine();
      const calls: string[] = [];
      let finishFirstStart!: () => void;
      vi.mocked(engine.start)
        .mockImplementationOnce(() => {
          calls.push('start 1');
          return new Promise<void>((resolve) => (finishFirstStart = resolve));
        })
        .mockImplementationOnce(async () => {
          calls.push('start 2');
        });
      vi.mocked(engine.stop).mockImplementation(async () => {
        calls.push('stop');
      });

      const first = service.startDictation();
      await vi.waitFor(() => expect(calls).toEqual(['start 1']));
      await service.stopDictation();
      const second = startNewer();
      await settledTick();
      finishFirstStart();
      await Promise.all([first, second]);

      expect(calls.at(-1)).toBe('start 2');
      expect(calls.filter((call) => call === 'start 2')).toHaveLength(1);
    },
  );

  it.each<[string, () => Promise<unknown>, (engine: { start: unknown }) => void]>([
    [
      'listening session failed to start',
      () => service.startListening().catch(() => undefined),
      (engine) =>
        vi.mocked(engine.start as () => Promise<void>).mockRejectedValueOnce(new Error('denied')),
    ],
    [
      'dictation session failed to start',
      () => service.startDictation().catch(() => undefined),
      (engine) =>
        vi.mocked(engine.start as () => Promise<void>).mockRejectedValueOnce(new Error('denied')),
    ],
    [
      'dictation session was started and stopped again',
      async () => {
        await service.startDictation();
        await service.stopDictation();
      },
      () => undefined,
    ],
    [
      'listening session was started and stopped again',
      async () => {
        await service.startListening();
        await service.stopListening();
      },
      () => undefined,
    ],
  ])(
    'closes the microphone of a late dictation start after a newer %s',
    async (_name, runNewer, prepare) => {
      const engine = await sttEngine();
      let finishFirstStart!: () => void;
      vi.mocked(engine.start).mockImplementationOnce(
        () => new Promise<void>((resolve) => (finishFirstStart = resolve)),
      );
      const first = service.startDictation();
      await vi.waitFor(() => expect(engine.start).toHaveBeenCalledTimes(1));
      await service.stopDictation();
      prepare(engine);
      await runNewer();
      vi.mocked(engine.stop).mockClear();

      finishFirstStart();
      await first;
      expect(engine.stop).toHaveBeenCalledTimes(1);
    },
  );

  it('closes the shared engine when a direct listening start fails', async () => {
    const engine = await sttEngine();
    vi.mocked(engine.start).mockRejectedValueOnce(new Error('denied'));
    await expect(service.startListening()).rejects.toThrow('denied');
    expect(engine.stop).toHaveBeenCalledTimes(1);
  });
});

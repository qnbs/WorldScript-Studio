import type { MutableRefObject } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import type { WebGpuAdapterInfo } from '../../services/ai/webGpuDetectorService';
import { detectWebGpuDetails } from '../../services/ai/webGpuDetectorService';
import {
  type LocalServerDiagnostic,
  listLocalBackendModels,
  testAIConnection,
} from '../../services/aiProviderService';
import { isTauriRuntime } from '../../services/tauriRuntime';
import type { AdvancedAiSettings, AIProvider, LocalBackendPreset } from '../../types';

// QNBS-v3 (#1439): AiProviderCard's connection state (test status, local diagnostic, model list, WebGPU probe) moved here unchanged, so the card only renders. One request id guards all of it; the effects keep their former order: diagnostic context, connection-context reset, WebGPU probe.

export type ConnectionTestStatus = 'idle' | 'loading' | 'ok' | 'error';

interface LocalDiagnosticState {
  context: string;
  diagnostic: LocalServerDiagnostic;
}

type RequestIdRef = MutableRefObject<number>;
type Translate = ReturnType<typeof useTranslation>['t'];
type TestConnectionResult = Awaited<ReturnType<typeof testAIConnection>>;

// QNBS-v3: extracted out of AiProviderCard to keep its cognitive complexity under the CI threshold (moved here with the rest of the connection state in #1439) — this effect's only job is invalidating stale in-flight tests/model-loads when the connection context changes (none of the five values need to be READ, only reacted to).
function useConnectionContextReset(
  testRequestIdRef: MutableRefObject<number>,
  setTestStatus: (status: 'idle') => void,
  setTestError: (error: string) => void,
  setIsLoadingModels: (loading: false) => void,
  setOllamaModels: (models: string[]) => void,
  provider: AIProvider,
  ollamaBaseUrl: string,
  localBackendPreset: LocalBackendPreset,
  openAiCompatibleBaseUrl: string,
  browserOllamaEnabled: boolean,
) {
  useEffect(() => {
    void provider;
    void ollamaBaseUrl;
    void localBackendPreset;
    void openAiCompatibleBaseUrl;
    void browserOllamaEnabled;
    testRequestIdRef.current += 1;
    setTestStatus('idle');
    setTestError('');
    // QNBS-v3: without this, a model-load left in flight when the context changes never gets reset (its own stale-check skips setIsLoadingModels(false) too) and the button stays permanently disabled until another load happens to be triggered.
    setIsLoadingModels(false);
    // QNBS-v3: without this, the previous backend's model buttons stay rendered until a new load completes — a user can select a model id that doesn't exist on the newly selected server.
    setOllamaModels([]);
  }, [
    testRequestIdRef,
    setTestStatus,
    setTestError,
    setIsLoadingModels,
    setOllamaModels,
    provider,
    ollamaBaseUrl,
    localBackendPreset,
    openAiCompatibleBaseUrl,
    browserOllamaEnabled,
  ]);
}

// QNBS-v3: converts an inline stale-request guard into a function call so hook callbacks stay under the cognitive complexity gate.
function applyWhen(predicate: () => boolean, apply: () => void): void {
  if (predicate()) apply();
}

/**
 * The text of a failed test. QNBS-v3: `kind` is a stable, i18n-mappable classification — prefer it
 * over the raw `error` string (a technical/English message kept for logs) so every failure path
 * across all providers renders localized text, not leaked English.
 */
export function describeTestFailure(result: TestConnectionResult, t: Translate): string {
  return result.kind
    ? t(`settings.ai.testError.${result.kind}`, result.params)
    : (result.error ?? t('settings.ai.connectionFailed'));
}

/** Every value a completed local diagnostic depends on; a change hides the old diagnostic. */
export function localDiagnosticContextKey(
  advancedAi: Pick<
    AdvancedAiSettings,
    'provider' | 'ollamaBaseUrl' | 'localBackendPreset' | 'openAiCompatibleBaseUrl'
  >,
  browserOllamaEnabled: boolean,
  isDesktop: boolean,
): string {
  return [
    advancedAi.provider,
    advancedAi.ollamaBaseUrl,
    advancedAi.localBackendPreset,
    advancedAi.openAiCompatibleBaseUrl,
    browserOllamaEnabled ? 'browser-enabled' : 'desktop-only',
    isDesktop ? 'tauri-runtime' : 'browser-runtime',
  ].join('\u0000');
}

function useConnectionTestState(testRequestIdRef: RequestIdRef, localDiagnosticContext: string) {
  const [testStatus, setTestStatus] = useState<ConnectionTestStatus>('idle');
  const [testError, setTestError] = useState('');
  const [localDiagnostic, setLocalDiagnostic] = useState<LocalDiagnosticState | null>(null);
  const diagnosticContextRef = useRef<string | null>(null);
  const visibleLocalDiagnostic =
    localDiagnostic?.context === localDiagnosticContext ? localDiagnostic.diagnostic : null;

  useEffect(() => {
    // QNBS-v3: A completed diagnostic only describes the exact local endpoint context that was tested.
    if (diagnosticContextRef.current === localDiagnosticContext) return;
    diagnosticContextRef.current = localDiagnosticContext;
    testRequestIdRef.current += 1;
    setTestStatus('idle');
    setTestError('');
    setLocalDiagnostic(null);
  }, [localDiagnosticContext, testRequestIdRef]);

  // Stable across renders (useState setters never change), so callbacks may depend on it.
  const setters = useMemo(() => ({ setTestStatus, setTestError, setLocalDiagnostic }), []);

  return { testStatus, testError, visibleLocalDiagnostic, setters };
}

/** Result of the last model load: `loaded` with an empty list means the server reported none. */
export type ModelLoadOutcome = 'idle' | 'loaded' | 'failed';

/**
 * The model list API turns every server failure into an empty list. Before announcing "no models",
 * the connection test (which classifies failures) tells a reachable empty server from a broken one;
 * when that probe succeeds with models (the first request failed transiently), its models are used.
 */
async function classifyEmptyModelList(
  advancedAi: Pick<AdvancedAiSettings, 'ollamaBaseUrl' | 'localBackendPreset'>,
  browserOllamaEnabled: boolean,
): Promise<{ outcome: ModelLoadOutcome; models: string[] }> {
  const probe = await testAIConnection('ollama', {
    ollamaBaseUrl: advancedAi.ollamaBaseUrl,
    localBackendPreset: advancedAi.localBackendPreset,
    browserOllamaEnabled,
  });
  const models = probe.ok ? (probe.localServer?.modelNames ?? []) : [];
  return { outcome: probe.ok || probe.kind === 'noModels' ? 'loaded' : 'failed', models };
}

function useLocalModelList(
  testRequestIdRef: RequestIdRef,
  advancedAi: Pick<AdvancedAiSettings, 'ollamaBaseUrl' | 'localBackendPreset'>,
  browserOllamaEnabled: boolean,
) {
  const { ollamaBaseUrl, localBackendPreset } = advancedAi;
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [modelLoadOutcome, setModelLoadOutcome] = useState<ModelLoadOutcome>('idle');
  // QNBS-v3 (#1452): separate load generation prevents overlapping loadModels() calls from clobbering newer state or prematurely clearing isLoadingModels.
  const loadRequestIdRef = useRef(0);
  // QNBS-v3 (#1452): a context change clears the outcome with the list, so a stale "no models"/"failed" line never describes the new server.
  const resetModels = useCallback((models: string[]) => {
    loadRequestIdRef.current += 1;
    setOllamaModels(models);
    setModelLoadOutcome('idle');
  }, []);

  const loadModels = useCallback(async () => {
    // QNBS-v3 (#266, ADR-0017): never probe localhost from the PWA by default — the request is CORS/PNA-blocked anyway and only produces console noise. Local servers are desktop-only unless the user has explicitly opted into the browser-Ollama flag (and configured their own server's OLLAMA_ORIGINS accordingly).
    if (!isTauriRuntime() && !browserOllamaEnabled) {
      setOllamaModels([]);
      return;
    }
    const contextId = testRequestIdRef.current;
    const loadId = ++loadRequestIdRef.current;
    const isLatest = () =>
      testRequestIdRef.current === contextId && loadRequestIdRef.current === loadId;
    setIsLoadingModels(true);
    setModelLoadOutcome('idle');
    try {
      const models = await listLocalBackendModels(ollamaBaseUrl, localBackendPreset);
      if (!isLatest()) return;
      const result =
        models.length > 0
          ? { outcome: 'loaded' as const, models }
          : await classifyEmptyModelList(
              { ollamaBaseUrl, localBackendPreset },
              browserOllamaEnabled,
            );
      applyWhen(isLatest, () => {
        setOllamaModels(result.models);
        setModelLoadOutcome(result.outcome);
      });
    } catch {
      applyWhen(isLatest, () => {
        setOllamaModels([]);
        setModelLoadOutcome('failed');
      });
    } finally {
      applyWhen(isLatest, () => setIsLoadingModels(false));
    }
  }, [testRequestIdRef, ollamaBaseUrl, localBackendPreset, browserOllamaEnabled]);

  return {
    ollamaModels,
    resetModels,
    isLoadingModels,
    setIsLoadingModels,
    modelLoadOutcome,
    loadModels,
  };
}

function useWebGpuProbe(testRequestIdRef: RequestIdRef, provider: AIProvider) {
  // QNBS-v3: GPU probe runs once when WebLLM tab is selected — no polling. Default 'unknown' (not null) so "never tested" and "tested, inconclusive" render identically without a separate null-check — isProbingGpu below is what distinguishes "actively checking".
  const [gpuInfo, setGpuInfo] = useState<WebGpuAdapterInfo>({ status: 'unknown' });
  // QNBS-v3: without this, the WebGPU badge rendered a permanent spinner until the user clicked Test Connection, since gpuInfo had no other signal for "a probe is currently running".
  const [isProbingGpu, setIsProbingGpu] = useState(false);
  // QNBS-v3 (#1452): dedicated probe generation lets leaving webllm or overlapping probes invalidate in-flight results cleanly without leaking isProbingGpu.
  const probeRequestIdRef = useRef(0);

  // QNBS-v3: shared by the auto-probe effect below and the manual Test Connection click.
  const probeWebGpu = useCallback(
    (requestId: number) => {
      const probeId = ++probeRequestIdRef.current;
      const isCurrentProbe = () =>
        probeRequestIdRef.current === probeId && testRequestIdRef.current === requestId;
      setIsProbingGpu(true);
      void detectWebGpuDetails()
        .then((info) => applyWhen(isCurrentProbe, () => setGpuInfo(info)))
        .catch(() => applyWhen(isCurrentProbe, () => setGpuInfo({ status: 'unknown' })))
        .finally(() => applyWhen(isCurrentProbe, () => setIsProbingGpu(false)));
    },
    [testRequestIdRef],
  );

  // QNBS-v3 regression: restores the auto-probe-on-selection UX lost when an earlier commit removed
  // the combined ollama+webllm auto-test effect — WebGPU detection is a local hardware check, not a
  // network request, so the CORS/privacy rationale for dropping the Ollama auto-test doesn't apply.
  // Runs after useConnectionContextReset's bump so it always reads the current request id.
  useEffect(() => {
    if (provider === 'webllm') {
      probeWebGpu(testRequestIdRef.current);
    } else {
      probeRequestIdRef.current += 1;
      setIsProbingGpu(false);
    }
    return () => {
      probeRequestIdRef.current += 1;
    };
  }, [provider, probeWebGpu, testRequestIdRef]);

  return { gpuInfo, isProbingGpu, probeWebGpu };
}

type ConnectionTestSetters = ReturnType<typeof useConnectionTestState>['setters'];

/** Applies a finished test to the state: status, then the error text or the local diagnostic. */
function applyTestResult(
  result: TestConnectionResult,
  requestContext: string,
  state: ConnectionTestSetters,
  t: Translate,
): void {
  state.setTestStatus(result.ok ? 'ok' : 'error');
  if (!result.ok) {
    state.setTestError(describeTestFailure(result, t));
    return;
  }
  state.setLocalDiagnostic(
    result.localServer ? { context: requestContext, diagnostic: result.localServer } : null,
  );
}

interface ConnectionTestRunnerInput {
  testRequestIdRef: RequestIdRef;
  advancedAi: Pick<
    AdvancedAiSettings,
    'provider' | 'ollamaBaseUrl' | 'localBackendPreset' | 'openAiCompatibleBaseUrl'
  >;
  browserOllamaEnabled: boolean;
  localDiagnosticContext: string;
  state: ConnectionTestSetters;
  probeWebGpu: (requestId: number) => void;
  setIsLoadingModels: (loading: false) => void;
}

function useConnectionTestRunner({
  testRequestIdRef,
  advancedAi,
  browserOllamaEnabled,
  localDiagnosticContext,
  state,
  probeWebGpu,
  setIsLoadingModels,
}: ConnectionTestRunnerInput): () => Promise<void> {
  const { t } = useTranslation();
  const { provider, ollamaBaseUrl, localBackendPreset, openAiCompatibleBaseUrl } = advancedAi;

  return useCallback(async () => {
    const requestId = ++testRequestIdRef.current;
    // QNBS-v3: superseding the load skips its guarded cleanup, so release its busy state here.
    setIsLoadingModels(false);
    const requestContext = localDiagnosticContext;
    state.setTestStatus('loading');
    state.setTestError('');
    state.setLocalDiagnostic(null);
    if (provider === 'webllm') probeWebGpu(requestId);
    try {
      const result = await testAIConnection(provider, {
        ollamaBaseUrl,
        localBackendPreset,
        openAiCompatibleBaseUrl,
        browserOllamaEnabled,
      });
      if (testRequestIdRef.current !== requestId) return; // stale — superseded by a newer request
      applyTestResult(result, requestContext, state, t);
    } catch (e) {
      if (testRequestIdRef.current !== requestId) return; // stale — superseded by a newer request
      state.setTestStatus('error');
      state.setTestError(e instanceof Error ? e.message : t('settings.ai.unknownError'));
    }
  }, [
    testRequestIdRef,
    provider,
    ollamaBaseUrl,
    localBackendPreset,
    openAiCompatibleBaseUrl,
    browserOllamaEnabled,
    localDiagnosticContext,
    probeWebGpu,
    setIsLoadingModels,
    state,
    t,
  ]);
}

export interface AiProviderConnectionInput {
  advancedAi: AdvancedAiSettings;
  browserOllamaEnabled: boolean;
  isDesktop: boolean;
}

export function useAiProviderConnection({
  advancedAi,
  browserOllamaEnabled,
  isDesktop,
}: AiProviderConnectionInput) {
  const { provider, ollamaBaseUrl, localBackendPreset, openAiCompatibleBaseUrl } = advancedAi;
  // QNBS-v3 (CodeRabbit CWE-209): monotonic guard against a stale in-flight test result (button click or the auto-test effect) overwriting state after the provider/desktop context has since moved on — e.g. a switch to Ollama-in-browser must not let an older request's raw error text land in testError once ollamaUntestable becomes true.
  const testRequestIdRef = useRef(0);
  useEffect(
    () => () => {
      testRequestIdRef.current += 1;
    },
    [],
  );
  const localDiagnosticContext = localDiagnosticContextKey(
    advancedAi,
    browserOllamaEnabled,
    isDesktop,
  );
  const test = useConnectionTestState(testRequestIdRef, localDiagnosticContext);
  const models = useLocalModelList(testRequestIdRef, advancedAi, browserOllamaEnabled);
  const { setTestStatus, setTestError } = test.setters;

  // QNBS-v3: any connection-context change invalidates in-flight tests/model-loads — without this, only an explicit second handleTest() call bumped the guard, so editing the endpoint/preset/URL mid-request let a stale response land under the new context. Also replaces the old key={provider} remount (which discarded unsaved openaiKey/grokKey/anthropicKey input).
  useConnectionContextReset(
    testRequestIdRef,
    setTestStatus,
    setTestError,
    models.setIsLoadingModels,
    models.resetModels,
    provider,
    ollamaBaseUrl,
    localBackendPreset,
    openAiCompatibleBaseUrl,
    browserOllamaEnabled,
  );
  const gpu = useWebGpuProbe(testRequestIdRef, provider);
  const { probeWebGpu } = gpu;

  const runTest = useConnectionTestRunner({
    testRequestIdRef,
    advancedAi,
    browserOllamaEnabled,
    localDiagnosticContext,
    state: test.setters,
    setIsLoadingModels: models.setIsLoadingModels,
    probeWebGpu,
  });

  return {
    testStatus: test.testStatus,
    setTestStatus,
    testError: test.testError,
    visibleLocalDiagnostic: test.visibleLocalDiagnostic,
    ollamaModels: models.ollamaModels,
    isLoadingModels: models.isLoadingModels,
    modelLoadOutcome: models.modelLoadOutcome,
    loadModels: models.loadModels,
    gpuInfo: gpu.gpuInfo,
    isProbingGpu: gpu.isProbingGpu,
    runTest,
  };
}

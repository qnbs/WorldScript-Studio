import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gpuStatusBadgeClass } from '../../../components/settings/BrowserRuntimeProviderFields';
import { useStoredApiKeyDraft } from '../../../components/settings/CloudProviderFields';
import {
  scanStateBadgeClass,
  scanStateLabel,
} from '../../../components/settings/OllamaProviderFields';
import {
  describeTestFailure,
  localDiagnosticContextKey,
} from '../../../components/settings/useAiProviderConnection';
import { storageService } from '../../../services/storageService';

// QNBS-v3 (#1439): the helpers extracted from AiProviderCard. The card's own suite pins the rendered behaviour end to end; these pin each lookup's full domain, so a dropped or swapped entry fails here even when no card test happens to render that state.

vi.mock('../../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k, language: 'en' }),
}));

vi.mock('../../../services/storageService', () => ({
  storageService: {
    getApiKey: vi.fn().mockResolvedValue(null),
    saveApiKey: vi.fn().mockResolvedValue(undefined),
    clearApiKey: vi.fn().mockResolvedValue(undefined),
  },
}));

const SUCCESS = 'bg-[var(--sc-success-bg)] text-[var(--sc-success-fg)]';
const DANGER = 'bg-[var(--sc-danger-bg)] text-[var(--sc-danger-fg)]';
const WARNING = 'bg-[var(--sc-warning-bg)] text-[var(--sc-warning-fg)]';

afterEach(() => {
  vi.clearAllMocks();
});

describe('scanned endpoint badge and label', () => {
  it.each([
    ['ok', SUCCESS],
    ['unreachable', DANGER],
    ['timeout', WARNING],
    ['http', WARNING],
  ] as const)('%s uses the %s badge', (state, expected) => {
    expect(scanStateBadgeClass(state)).toBe(expected);
  });

  it.each([
    [{ state: 'ok' }, 'settings.ai.scanOk'],
    [{ state: 'unreachable' }, 'settings.ai.scanNo'],
    [{ state: 'timeout' }, 'settings.ai.scanStateTimeout'],
    [{ state: 'http' }, 'settings.ai.scanStateHttp'],
    [{ state: 'http', status: 503 }, 'settings.ai.scanStateHttp (503)'],
    // A status code is named only for an HTTP answer, as before the extraction.
    [{ state: 'ok', status: 200 }, 'settings.ai.scanOk'],
  ] as const)('labels %o as %s', (row, expected) => {
    expect(scanStateLabel(row, (k) => k)).toBe(expected);
  });
});

describe('WebGPU status badge', () => {
  it.each([
    ['available', SUCCESS],
    ['unavailable', DANGER],
    ['unknown', WARNING],
  ] as const)('%s uses the %s badge', (status, expected) => {
    expect(gpuStatusBadgeClass(status)).toBe(expected);
  });
});

describe('describeTestFailure', () => {
  // Same shape as the I18nContext `t`: generic in its return type, which a plain string echo satisfies.
  const t = <T = string>(key: string, params?: Record<string, string | number>): T =>
    (params ? `${key}:${JSON.stringify(params)}` : key) as T;

  it('prefers the classified kind, with its params', () => {
    expect(
      describeTestFailure(
        { ok: false, kind: 'httpError', error: 'raw English', params: { status: 401 } },
        t,
      ),
    ).toBe('settings.ai.testError.httpError:{"status":401}');
  });

  it('falls back to the raw error, then to the generic text', () => {
    expect(describeTestFailure({ ok: false, error: 'raw' }, t)).toBe('raw');
    expect(describeTestFailure({ ok: false }, t)).toBe('settings.ai.connectionFailed');
  });
});

describe('localDiagnosticContextKey', () => {
  const base = {
    provider: 'ollama',
    ollamaBaseUrl: 'http://localhost:11434',
    localBackendPreset: 'ollama_default',
    openAiCompatibleBaseUrl: '',
  } as const;
  const key = localDiagnosticContextKey(base, false, true);

  it.each([
    ['provider', { ...base, provider: 'webllm' as const }, false, true],
    ['server URL', { ...base, ollamaBaseUrl: 'http://lan:11434' }, false, true],
    ['preset', { ...base, localBackendPreset: 'lm_studio' as const }, false, true],
    ['OpenAI-compatible URL', { ...base, openAiCompatibleBaseUrl: 'https://x' }, false, true],
    ['browser opt-in', base, true, true],
    ['runtime', base, false, false],
  ])('changes with the %s', (_name, advancedAi, browserOllamaEnabled, isDesktop) => {
    expect(localDiagnosticContextKey(advancedAi, browserOllamaEnabled, isDesktop)).not.toBe(key);
  });

  it('is stable for the same context', () => {
    expect(localDiagnosticContextKey({ ...base }, false, true)).toBe(key);
  });
});

describe('useStoredApiKeyDraft', () => {
  it('loads the stored key for its provider once', async () => {
    vi.mocked(storageService.getApiKey).mockResolvedValueOnce('sk-stored');
    const { result } = renderHook(() => useStoredApiKeyDraft('openai'));
    await waitFor(() => expect(result.current.value).toBe('sk-stored'));
    expect(storageService.getApiKey).toHaveBeenCalledTimes(1);
    expect(storageService.getApiKey).toHaveBeenCalledWith('openai');
  });

  it('keeps an empty draft when loading fails', async () => {
    vi.mocked(storageService.getApiKey).mockRejectedValueOnce(new Error('locked'));
    const { result } = renderHook(() => useStoredApiKeyDraft('grok'));
    await waitFor(() => expect(storageService.getApiKey).toHaveBeenCalledWith('grok'));
    expect(result.current.value).toBe('');
  });

  it('saves the trimmed key and reports saving until it is stored', async () => {
    let finish: () => void = () => {};
    vi.mocked(storageService.saveApiKey).mockImplementationOnce(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    const { result } = renderHook(() => useStoredApiKeyDraft('anthropic'));
    act(() => result.current.setValue('  sk-ant-new  '));
    let saving: Promise<void> = Promise.resolve();
    act(() => {
      saving = result.current.save();
    });
    expect(result.current.isSaving).toBe(true);
    await act(async () => {
      finish();
      await saving;
    });
    expect(storageService.saveApiKey).toHaveBeenCalledWith('anthropic', 'sk-ant-new');
    expect(storageService.clearApiKey).not.toHaveBeenCalled();
    expect(result.current.isSaving).toBe(false);
  });

  it('clears the stored key when the draft is blank', async () => {
    const { result } = renderHook(() => useStoredApiKeyDraft('openai'));
    act(() => result.current.setValue('   '));
    await act(() => result.current.save());
    expect(storageService.clearApiKey).toHaveBeenCalledWith('openai');
    expect(storageService.saveApiKey).not.toHaveBeenCalled();
  });

  it('ends the saving state when storing fails', async () => {
    vi.mocked(storageService.saveApiKey).mockRejectedValueOnce(new Error('quota'));
    const { result } = renderHook(() => useStoredApiKeyDraft('grok'));
    act(() => result.current.setValue('xai-1'));
    await act(() => expect(result.current.save()).rejects.toThrow('quota'));
    expect(result.current.isSaving).toBe(false);
  });

  it('does not overwrite a user-typed draft when the initial stored-key lookup resolves late', async () => {
    let resolveLoad: (value: string | null) => void = () => {};
    vi.mocked(storageService.getApiKey).mockImplementationOnce(
      () => new Promise((resolve) => (resolveLoad = resolve)),
    );
    const { result } = renderHook(() => useStoredApiKeyDraft('openai'));
    act(() => result.current.setValue('sk-user-typed'));
    await act(async () => {
      resolveLoad('sk-old-stored');
    });
    expect(result.current.value).toBe('sk-user-typed');
  });

  it('ignores a stale getApiKey result from a previous provider after switching providers', async () => {
    let resolveFirst: (value: string | null) => void = () => {};
    let resolveSecond: (value: string | null) => void = () => {};
    vi.mocked(storageService.getApiKey)
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
      .mockImplementationOnce(() => new Promise((resolve) => (resolveSecond = resolve)));
    const { result, rerender } = renderHook(({ provider }) => useStoredApiKeyDraft(provider), {
      initialProps: { provider: 'openai' },
    });
    rerender({ provider: 'grok' });
    await act(async () => {
      resolveSecond('xai-current');
    });
    expect(result.current.value).toBe('xai-current');
    await act(async () => {
      resolveFirst('sk-stale-openai');
    });
    expect(result.current.value).toBe('xai-current');
  });
});

import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiProviderCard } from '../../../components/settings/AiProviderCard';
import { useLocalEndpointScan } from '../../../components/settings/OllamaProviderFields';
import { useAiProviderConnection } from '../../../components/settings/useAiProviderConnection';
import { detectWebGpuDetails } from '../../../services/ai/webGpuDetectorService';
import {
  listLocalBackendModels,
  scanLocalOpenAiCompatibleEndpoints,
  testAIConnection,
} from '../../../services/aiProviderService';
import { storageService } from '../../../services/storageService';
import type { AdvancedAiSettings, AIProvider } from '../../../types';

// QNBS-v3 (#1439): drives the card's input handlers and the hook's failure paths, which the rendering suite never reaches; Select is native here.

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

vi.mock('../../../services/aiProviderService', () => ({
  listLocalBackendModels: vi.fn().mockResolvedValue([]),
  scanLocalOpenAiCompatibleEndpoints: vi.fn().mockResolvedValue([]),
  testAIConnection: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock('../../../services/ai/localBackendPresets', () => ({
  LOCAL_BACKEND_PRESET_DEFAULT_URL: {
    ollama_default: 'http://localhost:11434',
    lm_studio: 'http://localhost:1234',
    vllm: 'http://localhost:8000',
    custom: 'http://localhost:11434',
  },
}));

vi.mock('../../../services/ai/webGpuDetectorService', () => ({
  detectWebGpuDetails: vi.fn().mockResolvedValue({ status: 'available' }),
}));

vi.mock('../../../components/ui/Select', () => ({
  Select: ({
    id,
    value,
    onChange,
    options = [],
    ariaLabel,
  }: {
    id?: string;
    value: string;
    onChange: (value: string) => void;
    options?: { value: string; label: string }[];
    ariaLabel?: string;
  }) => (
    <select
      id={id}
      aria-label={ariaLabel ?? id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">—</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  ),
}));

const baseAi: AdvancedAiSettings = {
  model: 'gemini-2.5-flash',
  provider: 'gemini',
  temperature: 0.7,
  maxTokens: 4096,
  topP: 0.9,
  frequencyPenalty: 0,
  presencePenalty: 0,
  customPrompts: {},
  rateLimit: 60,
  ollamaBaseUrl: 'http://localhost:11434',
  localBackendPreset: 'ollama_default',
  openAiCompatibleBaseUrl: '',
  openAiSiteUrl: '',
  openAiSiteTitle: 'WorldScript Studio',
  hybridFallbackEnabled: false,
  hybridFallbackChain: [],
  ragMode: 'hybrid',
} as AdvancedAiSettings;

const onPatch = vi.fn();
const onProviderChange = vi.fn();
const onModelSelect = vi.fn();

function setDesktopRuntime(enabled: boolean): void {
  const w = window as Window & { __TAURI_INTERNALS__?: unknown };
  if (enabled) w.__TAURI_INTERNALS__ = {};
  else delete w.__TAURI_INTERNALS__;
}

function renderCard(provider: AIProvider, patch: Partial<AdvancedAiSettings> = {}) {
  return render(
    <AiProviderCard
      advancedAi={{ ...baseAi, provider, ...patch }}
      onAdvancedAiPatch={onPatch}
      onProviderChange={onProviderChange}
      onModelSelect={onModelSelect}
    />,
  );
}

afterEach(() => {
  setDesktopRuntime(false);
  vi.clearAllMocks();
});

describe('AiProviderCard — field handlers', () => {
  it('OpenAI-compatible: edits the key draft and patches base URL, site URL and site title', async () => {
    renderCard('openai');
    fireEvent.change(document.getElementById('openai-api-key') as HTMLInputElement, {
      target: { value: 'sk-new' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'settings.ai.save' }));
    await waitFor(() => expect(storageService.saveApiKey).toHaveBeenCalledWith('openai', 'sk-new'));

    for (const [id, field] of [
      ['openai-compat-base-url', 'openAiCompatibleBaseUrl'],
      ['openai-site-url', 'openAiSiteUrl'],
      ['openai-site-title', 'openAiSiteTitle'],
    ] as const) {
      fireEvent.change(document.getElementById(id) as HTMLInputElement, {
        target: { value: `value-of-${id}` },
      });
      expect(onPatch).toHaveBeenLastCalledWith({ [field]: `value-of-${id}` });
    }
  });

  it('Grok: the model selector reports the chosen model', () => {
    renderCard('grok', { model: 'grok-4.6' as AdvancedAiSettings['model'] });
    const select = document.getElementById('grok-model') as HTMLSelectElement;
    const option = select.options[1]?.value ?? '';
    fireEvent.change(select, { target: { value: option } });
    expect(onModelSelect).toHaveBeenCalledWith(option);
  });

  it('ONNX and Transformers.js report the chosen model', () => {
    const { unmount } = renderCard('onnx');
    const onnx = document.getElementById('onnx-model-select') as HTMLSelectElement;
    const onnxModel = onnx.options[1]?.value ?? '';
    fireEvent.change(onnx, { target: { value: onnxModel } });
    expect(onModelSelect).toHaveBeenLastCalledWith(onnxModel);
    unmount();

    renderCard('transformers', { model: 'Xenova/distilgpt2' as AdvancedAiSettings['model'] });
    fireEvent.change(document.getElementById('transformers-model-id') as HTMLInputElement, {
      target: { value: 'Xenova/gpt2' },
    });
    expect(onModelSelect).toHaveBeenLastCalledWith('Xenova/gpt2');
  });

  it('a preset sets its default URL; custom keeps the current URL', () => {
    renderCard('ollama', { ollamaBaseUrl: 'http://lan:11434' });
    const preset = document.getElementById('local-backend-preset') as HTMLSelectElement;
    fireEvent.change(preset, { target: { value: 'lm_studio' } });
    expect(onPatch).toHaveBeenLastCalledWith({
      localBackendPreset: 'lm_studio',
      ollamaBaseUrl: 'http://localhost:1234',
    });
    fireEvent.change(preset, { target: { value: 'custom' } });
    expect(onPatch).toHaveBeenLastCalledWith({
      localBackendPreset: 'custom',
      ollamaBaseUrl: 'http://lan:11434',
    });
  });

  it('desktop: a loaded model chip selects that model with the ollama/ prefix', async () => {
    setDesktopRuntime(true);
    vi.mocked(listLocalBackendModels).mockResolvedValueOnce(['llama3']);
    const user = userEvent.setup();
    renderCard('ollama');
    await user.click(screen.getByRole('button', { name: 'settings.ai.loadModels' }));
    await user.click(await screen.findByRole('button', { name: 'llama3' }));
    expect(onModelSelect).toHaveBeenCalledWith('ollama/llama3');
  });

  it('desktop: adopting a scanned URL that matches no preset switches to custom', async () => {
    setDesktopRuntime(true);
    vi.mocked(scanLocalOpenAiCompatibleEndpoints).mockResolvedValueOnce([
      {
        labelKey: 'settings.ai.scanLabelOther',
        baseUrl: 'http://localhost:9999',
        ok: true,
        state: 'ok',
      },
    ]);
    const user = userEvent.setup();
    renderCard('ollama');
    await user.click(screen.getByRole('button', { name: 'settings.ai.scanLocalPorts' }));
    await user.click(await screen.findByRole('button', { name: 'settings.ai.scanUseUrl' }));
    expect(onPatch).toHaveBeenLastCalledWith({
      ollamaBaseUrl: 'http://localhost:9999',
      localBackendPreset: 'custom',
    });
  });

  it('picking a provider reports it and resets a finished test to "not tested"', async () => {
    const user = userEvent.setup();
    renderCard('openai');
    await user.click(screen.getByRole('button', { name: 'settings.ai.testConnection' }));
    await screen.findByText('settings.ai.providerStatusConnected');

    await user.click(screen.getByRole('button', { name: 'settings.ai.provider.grok' }));
    expect(onProviderChange).toHaveBeenCalledWith('grok');
    expect(screen.getByText('settings.ai.providerStatusNotTested')).toBeTruthy();
  });
});

describe('useAiProviderConnection — failure paths', () => {
  const input = (provider: AIProvider, browserOllamaEnabled = false, isDesktop = false) => ({
    advancedAi: { ...baseAi, provider },
    browserOllamaEnabled,
    isDesktop,
  });

  it('browser without the opt-in: loading models never reaches the network', async () => {
    const { result } = renderHook(() => useAiProviderConnection(input('ollama')));
    await act(() => result.current.loadModels());
    expect(listLocalBackendModels).not.toHaveBeenCalled();
    expect(result.current.ollamaModels).toEqual([]);
  });

  it('a failed model load leaves an empty list and ends loading', async () => {
    vi.mocked(listLocalBackendModels).mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => useAiProviderConnection(input('ollama', true)));
    await act(() => result.current.loadModels());
    expect(result.current.ollamaModels).toEqual([]);
    expect(result.current.isLoadingModels).toBe(false);
  });

  it('a throwing test shows its message; a non-Error throw shows the generic text', async () => {
    vi.mocked(testAIConnection).mockRejectedValueOnce(new Error('socket closed'));
    const { result } = renderHook(() => useAiProviderConnection(input('openai')));
    await act(() => result.current.runTest());
    expect(result.current.testStatus).toBe('error');
    expect(result.current.testError).toBe('socket closed');

    vi.mocked(testAIConnection).mockRejectedValueOnce('not an error');
    await act(() => result.current.runTest());
    expect(result.current.testError).toBe('settings.ai.unknownError');
  });

  it('a throw from a superseded test is ignored', async () => {
    let reject: (reason: unknown) => void = () => {};
    vi.mocked(testAIConnection)
      .mockImplementationOnce(() => new Promise((_, r) => (reject = r)))
      .mockResolvedValueOnce({ ok: true });
    const { result } = renderHook(() => useAiProviderConnection(input('openai')));
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.runTest();
    });
    await act(() => result.current.runTest());
    await act(async () => {
      reject(new Error('late failure'));
      await first;
    });
    expect(result.current.testStatus).toBe('ok');
    expect(result.current.testError).toBe('');
  });

  it('a re-render with the same context keeps a finished test result', async () => {
    const { result, rerender } = renderHook((props) => useAiProviderConnection(props), {
      initialProps: input('openai'),
    });
    await act(() => result.current.runTest());
    rerender(input('openai'));
    expect(result.current.testStatus).toBe('ok');
  });

  it('switching away from webllm while a WebGPU probe is in flight clears isProbingGpu and ignores the stale result', async () => {
    let resolveProbe: (value: { status: 'available' }) => void = () => {};
    vi.mocked(detectWebGpuDetails).mockImplementationOnce(
      () => new Promise((resolve) => (resolveProbe = resolve)),
    );
    const { result, rerender } = renderHook((props) => useAiProviderConnection(props), {
      initialProps: input('webllm'),
    });
    expect(result.current.isProbingGpu).toBe(true);

    rerender(input('openai'));
    expect(result.current.isProbingGpu).toBe(false);

    await act(async () => {
      resolveProbe({ status: 'available' });
    });
    expect(result.current.isProbingGpu).toBe(false);
    expect(result.current.gpuInfo).toEqual({ status: 'unknown' });
  });

  it('overlapping loadModels calls keep the latest result and busy state when the first settles late', async () => {
    let resolveFirst: (models: string[]) => void = () => {};
    let resolveSecond: (models: string[]) => void = () => {};
    vi.mocked(listLocalBackendModels)
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
      .mockImplementationOnce(() => new Promise((resolve) => (resolveSecond = resolve)));
    const { result } = renderHook(() => useAiProviderConnection(input('ollama', true)));

    let first: Promise<void> = Promise.resolve();
    let second: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.loadModels();
      second = result.current.loadModels();
    });
    expect(result.current.isLoadingModels).toBe(true);

    await act(async () => {
      resolveFirst(['stale-model']);
      await first;
    });
    expect(result.current.isLoadingModels).toBe(true);
    expect(result.current.ollamaModels).toEqual([]);

    await act(async () => {
      resolveSecond(['fresh-model']);
      await second;
    });
    expect(result.current.isLoadingModels).toBe(false);
    expect(result.current.ollamaModels).toEqual(['fresh-model']);
  });
});

describe('useLocalEndpointScan — concurrency', () => {
  it('ignores a stale scan settling after a newer scan started and preserves busy state until the newer scan ends', async () => {
    let resolveFirst: (
      rows: Awaited<ReturnType<typeof scanLocalOpenAiCompatibleEndpoints>>,
    ) => void = () => {};
    let resolveSecond: (
      rows: Awaited<ReturnType<typeof scanLocalOpenAiCompatibleEndpoints>>,
    ) => void = () => {};
    vi.mocked(scanLocalOpenAiCompatibleEndpoints)
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
      .mockImplementationOnce(() => new Promise((resolve) => (resolveSecond = resolve)));
    const { result } = renderHook(() => useLocalEndpointScan(vi.fn()));

    let first: Promise<void> = Promise.resolve();
    let second: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.run();
      second = result.current.run();
    });
    expect(result.current.busy).toBe(true);

    await act(async () => {
      resolveFirst([
        {
          labelKey: 'settings.ai.scanLabelOllama',
          baseUrl: 'http://stale:11434',
          ok: true,
          state: 'ok',
        },
      ]);
      await first;
    });
    expect(result.current.busy).toBe(true);
    expect(result.current.rows).toEqual([]);

    await act(async () => {
      resolveSecond([
        {
          labelKey: 'settings.ai.scanLabelLmStudio',
          baseUrl: 'http://fresh:1234',
          ok: true,
          state: 'ok',
        },
      ]);
      await second;
    });
    expect(result.current.busy).toBe(false);
    expect(result.current.rows.map((r) => r.baseUrl)).toEqual(['http://fresh:1234']);
  });
});

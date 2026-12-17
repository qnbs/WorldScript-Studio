import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiProviderCard } from '../../../components/settings/AiProviderCard';
import { detectWebGpuDetails } from '../../../services/ai/webGpuDetectorService';
import {
  listLocalBackendModels,
  scanLocalOpenAiCompatibleEndpoints,
  testAIConnection,
} from '../../../services/aiProviderService';
import type { AdvancedAiSettings, AIProvider } from '../../../types';

// QNBS-v3 (#1452): pins the provider card's accessibility and translation fixes; each test fails on the code before them.

vi.mock('../../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, params?: Record<string, string>) =>
      params ? `${k}|${Object.values(params).join('|')}` : k,
    language: 'en',
  }),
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

vi.mock('../../../services/ai/webGpuDetectorService', () => ({
  detectWebGpuDetails: vi.fn().mockResolvedValue({ status: 'available' }),
}));

const baseAi = {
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
} as unknown as AdvancedAiSettings;

function setDesktopRuntime(enabled: boolean): void {
  const w = window as Window & { __TAURI_INTERNALS__?: unknown };
  if (enabled) w.__TAURI_INTERNALS__ = {};
  else delete w.__TAURI_INTERNALS__;
}

function renderCard(provider: AIProvider, patch: Partial<AdvancedAiSettings> = {}) {
  return render(
    <AiProviderCard
      advancedAi={{ ...baseAi, provider, ...patch }}
      onAdvancedAiPatch={vi.fn()}
      onProviderChange={vi.fn()}
      onModelSelect={vi.fn()}
    />,
  );
}

/** A promise the test settles itself, to observe a component while work is in flight. */
function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

afterEach(() => {
  setDesktopRuntime(false);
  vi.clearAllMocks();
});

describe('provider picker', () => {
  it('exposes the selected provider through aria-pressed and meets the touch target', () => {
    renderCard('grok');
    const grok = screen.getByRole('button', { name: 'settings.ai.provider.grok' });
    const gemini = screen.getByRole('button', { name: 'settings.ai.provider.gemini' });
    expect(grok).toHaveAttribute('aria-pressed', 'true');
    expect(gemini).toHaveAttribute('aria-pressed', 'false');
    expect(grok.className).toContain('min-h-touch');
  });
});

describe('Transformers.js model field', () => {
  it('shows the defined focus ring token, not the undefined --ring', () => {
    renderCard('transformers', { model: 'Xenova/distilgpt2' as AdvancedAiSettings['model'] });
    const field = document.getElementById('transformers-model-id') as HTMLInputElement;
    expect(field.className).toContain('focus-visible:ring-[var(--sc-ring-focus)]');
    expect(field.className).not.toContain('var(--ring)');
  });
});

describe('translated text', () => {
  it('builds the OpenAI-compatible URL placeholder from a key, with the URLs as parameters', () => {
    renderCard('openai');
    expect(document.getElementById('openai-compat-base-url')).toHaveAttribute(
      'placeholder',
      'settings.ai.openAiCompatUrlPlaceholder|https://api.openai.com|https://openrouter.ai/api',
    );
  });

  it.each(['high', 'medium', 'low'] as const)(
    'labels the %s VRAM tier with its key',
    async (tier) => {
      vi.mocked(detectWebGpuDetails).mockResolvedValueOnce({
        status: 'available',
        adapterDescription: 'Test GPU',
        vramTier: tier,
      });
      renderCard('webllm');
      expect(
        await screen.findByText(new RegExp(`settings\\.ai\\.webllm\\.vramTier\\.${tier}`)),
      ).toBeTruthy();
    },
  );
});

describe('loading states', () => {
  it('the WebGPU probe marks its region busy with a translated status until it ends', async () => {
    const probe = deferred<{ status: 'available' }>();
    vi.mocked(detectWebGpuDetails).mockReturnValueOnce(probe.promise);
    renderCard('webllm');
    const region = screen.getByTestId('webgpu-status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    const status = await screen.findByRole('status', { name: 'settings.ai.webllm.gpuChecking' });
    expect(region.contains(status)).toBe(true);
    expect(region).toHaveAttribute('aria-busy', 'true');

    probe.resolve({ status: 'available' });
    const result = await screen.findByText('settings.ai.webllm.gpuAvailable');
    // The same live region announces the result; a badge mounted with its text is not reliably read.
    expect(screen.getByTestId('webgpu-status')).toBe(region);
    expect(region.contains(result)).toBe(true);
    expect(region).toHaveAttribute('aria-busy', 'false');
  });

  it('desktop: loading models marks the model list busy with a translated status', async () => {
    setDesktopRuntime(true);
    const load = deferred<string[]>();
    vi.mocked(listLocalBackendModels).mockReturnValueOnce(load.promise);
    const user = userEvent.setup();
    renderCard('ollama');
    const list = screen.getByTestId('ollama-model-list');
    expect(list).toHaveAttribute('aria-live', 'polite');
    expect(list).toHaveAttribute('aria-busy', 'false');
    await user.click(screen.getByRole('button', { name: 'settings.ai.loadModels' }));

    expect(screen.getByRole('status', { name: 'settings.ai.loadingModels' })).toBeTruthy();
    expect(screen.getByTestId('ollama-model-list')).toBe(list);
    expect(list).toHaveAttribute('aria-busy', 'true');

    load.resolve(['llama3']);
    const chip = await screen.findByRole('button', { name: 'llama3' });
    expect(screen.getByTestId('ollama-model-list')).toBe(list);
    expect(list).toHaveAttribute('aria-live', 'polite');
    expect(list).toHaveAttribute('aria-busy', 'false');
    expect(list.contains(chip)).toBe(true);
    expect(list).toHaveTextContent('settings.ai.modelsFound|1');
    expect(chip.className).toContain('min-h-touch');
  });

  it('desktop: the port scan marks its region busy with a translated status', async () => {
    setDesktopRuntime(true);
    const scan = deferred<Awaited<ReturnType<typeof scanLocalOpenAiCompatibleEndpoints>>>();
    vi.mocked(scanLocalOpenAiCompatibleEndpoints).mockReturnValueOnce(scan.promise);
    const user = userEvent.setup();
    renderCard('ollama');
    const results = screen.getByTestId('local-scan-results');
    expect(results).toHaveAttribute('aria-live', 'polite');
    await user.click(screen.getByRole('button', { name: 'settings.ai.scanLocalPorts' }));

    const status = screen.getByRole('status', { name: 'settings.ai.scanningPorts' });
    expect(status.closest('[aria-busy]')).toHaveAttribute('aria-busy', 'true');

    scan.resolve([
      {
        labelKey: 'settings.ai.scanLabelOllama',
        baseUrl: 'http://localhost:11434',
        ok: true,
        state: 'ok',
      },
    ]);
    const adopt = await screen.findByRole('button', { name: 'settings.ai.scanUseUrl' });
    await waitFor(() => expect(adopt.closest('[aria-busy]')).toHaveAttribute('aria-busy', 'false'));
    expect(screen.getByTestId('local-scan-results')).toBe(results);
    expect(results.contains(adopt)).toBe(true);
    expect(adopt.className).toContain('min-h-touch');
  });

  it('save and test spinners carry translated labels, not the English default', async () => {
    const { storageService } = await import('../../../services/storageService');
    const save = deferred<void>();
    vi.mocked(storageService.saveApiKey).mockReturnValueOnce(save.promise);
    const user = userEvent.setup();
    renderCard('openai');
    await user.type(document.getElementById('openai-api-key') as HTMLInputElement, 'sk-1');
    await user.click(screen.getByRole('button', { name: 'settings.ai.save' }));
    expect(screen.getByRole('status', { name: 'common.saving' })).toBeTruthy();
    expect(screen.queryByRole('status', { name: 'Loading…' })).toBeNull();
    save.resolve();
    await waitFor(() => expect(screen.queryByRole('status', { name: 'common.saving' })).toBeNull());
  });
});

describe('announced outcomes (desktop)', () => {
  async function loadModels(result: () => Promise<string[]>) {
    setDesktopRuntime(true);
    vi.mocked(listLocalBackendModels).mockImplementationOnce(result);
    const user = userEvent.setup();
    const view = renderCard('ollama');
    await user.click(screen.getByRole('button', { name: 'settings.ai.loadModels' }));
    return view;
  }

  it('announces an empty model list instead of rendering nothing', async () => {
    await loadModels(async () => []);
    const list = screen.getByTestId('ollama-model-list');
    await waitFor(() => expect(list).toHaveTextContent('settings.ai.modelsEmpty'));
    expect(list).not.toHaveTextContent('settings.ai.modelsFound');
  });

  it("uses the probe's models when the first list failed transiently but the probe succeeds", async () => {
    vi.mocked(testAIConnection).mockResolvedValueOnce({
      ok: true,
      localServer: {
        normalizedEndpoint: 'http://localhost:11434',
        transport: 'tauri-http',
        modelNames: ['llama3'],
      },
    });
    await loadModels(async () => []);
    const list = screen.getByTestId('ollama-model-list');
    await waitFor(() => expect(list).toHaveTextContent('settings.ai.modelsFound'));
    expect(list).not.toHaveTextContent('settings.ai.modelsEmpty');
    expect(screen.getByRole('button', { name: /llama3/ })).toBeTruthy();
    expect(testAIConnection).toHaveBeenCalledTimes(1);
  });

  it('makes no second request when the first list already has models', async () => {
    await loadModels(async () => ['llama3']);
    await waitFor(() =>
      expect(screen.getByTestId('ollama-model-list')).toHaveTextContent('settings.ai.modelsFound'),
    );
    expect(testAIConnection).not.toHaveBeenCalled();
  });

  it.each([
    ['unreachable', 'settings.ai.modelsLoadFailed'],
    ['timeout', 'settings.ai.modelsLoadFailed'],
    ['invalidResponse', 'settings.ai.modelsLoadFailed'],
    ['noModels', 'settings.ai.modelsEmpty'],
  ] as const)(
    'an empty list from a server whose check reports %s announces %s',
    async (kind, key) => {
      vi.mocked(testAIConnection).mockResolvedValueOnce({ ok: false, kind });
      await loadModels(async () => []);
      const list = screen.getByTestId('ollama-model-list');
      await waitFor(() => expect(list).toHaveTextContent(key));
      expect(testAIConnection).toHaveBeenCalledWith(
        'ollama',
        expect.objectContaining({ ollamaBaseUrl: 'http://localhost:11434' }),
      );
    },
  );

  it('announces a failed model load instead of swallowing it', async () => {
    await loadModels(async () => {
      throw new Error('ECONNREFUSED');
    });
    const list = screen.getByTestId('ollama-model-list');
    await waitFor(() => expect(list).toHaveTextContent('settings.ai.modelsLoadFailed'));
    expect(list).not.toHaveTextContent('ECONNREFUSED');
    expect(list).toHaveAttribute('aria-busy', 'false');
  });

  it('a connection test releases a pending probe without letting it finish a newer load', async () => {
    const probe = deferred<Awaited<ReturnType<typeof testAIConnection>>>();
    vi.mocked(testAIConnection)
      .mockReturnValueOnce(probe.promise)
      .mockResolvedValueOnce({ ok: true });
    const user = userEvent.setup();
    await loadModels(async () => []);
    expect(testAIConnection).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'settings.ai.testConnection' }));
    const button = screen.getByRole('button', { name: 'settings.ai.loadModels' });
    expect(button).toBeEnabled();

    const next = deferred<string[]>();
    vi.mocked(listLocalBackendModels).mockReturnValueOnce(next.promise);
    await user.click(button);
    await act(async () => {
      probe.resolve({ ok: true });
    });
    const list = screen.getByTestId('ollama-model-list');
    expect(list).toHaveAttribute('aria-busy', 'true');
    expect(list).not.toHaveTextContent('settings.ai.modelsEmpty');
    next.resolve(['fresh']);
    expect(await screen.findByRole('button', { name: 'fresh' })).toBeTruthy();
    expect(list).toHaveAttribute('aria-busy', 'false');
  });

  it('a load superseded by a server change announces nothing stale', async () => {
    const load = deferred<string[]>();
    const view = await loadModels(() => load.promise);
    view.rerender(
      <AiProviderCard
        advancedAi={{ ...baseAi, provider: 'ollama', ollamaBaseUrl: 'http://10.0.0.5:11434' }}
        onAdvancedAiPatch={vi.fn()}
        onProviderChange={vi.fn()}
        onModelSelect={vi.fn()}
      />,
    );
    load.resolve(['stale-model']);
    const list = screen.getByTestId('ollama-model-list');
    await waitFor(() => expect(list).toHaveAttribute('aria-busy', 'false'));
    expect(screen.queryByRole('button', { name: 'stale-model' })).toBeNull();
    expect(list).not.toHaveTextContent('settings.ai.models');
  });

  it('a server change clears the previous outcome', async () => {
    const view = await loadModels(async () => {
      throw new Error('down');
    });
    const list = screen.getByTestId('ollama-model-list');
    await waitFor(() => expect(list).toHaveTextContent('settings.ai.modelsLoadFailed'));
    view.rerender(
      <AiProviderCard
        advancedAi={{ ...baseAi, provider: 'ollama', ollamaBaseUrl: 'http://10.0.0.5:11434' }}
        onAdvancedAiPatch={vi.fn()}
        onProviderChange={vi.fn()}
        onModelSelect={vi.fn()}
      />,
    );
    await waitFor(() => expect(list).not.toHaveTextContent('settings.ai.modelsLoadFailed'));
  });

  it('a rejected port scan is announced and leaves no stale rows', async () => {
    setDesktopRuntime(true);
    vi.mocked(scanLocalOpenAiCompatibleEndpoints)
      .mockResolvedValueOnce([
        {
          labelKey: 'settings.ai.scanLabelOllama',
          baseUrl: 'http://localhost:11434',
          ok: true,
          state: 'ok',
        },
      ])
      .mockRejectedValueOnce(new Error('boom'));
    const user = userEvent.setup();
    renderCard('ollama');
    const scanButton = screen.getByRole('button', { name: 'settings.ai.scanLocalPorts' });
    await user.click(scanButton);
    await screen.findByRole('button', { name: 'settings.ai.scanUseUrl' });

    await user.click(scanButton);
    const results = screen.getByTestId('local-scan-results');
    await waitFor(() => expect(results).toHaveTextContent('settings.ai.scanFailed'));
    expect(screen.queryByRole('button', { name: 'settings.ai.scanUseUrl' })).toBeNull();
    expect(scanButton).toBeEnabled();
  });
});

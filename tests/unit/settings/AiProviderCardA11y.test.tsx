import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiProviderCard } from '../../../components/settings/AiProviderCard';
import { detectWebGpuDetails } from '../../../services/ai/webGpuDetectorService';
import {
  listLocalBackendModels,
  scanLocalOpenAiCompatibleEndpoints,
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
    const status = await screen.findByRole('status', { name: 'settings.ai.webllm.gpuChecking' });
    expect(status.closest('[aria-busy]')).toHaveAttribute('aria-busy', 'true');

    probe.resolve({ status: 'available' });
    await screen.findByText('settings.ai.webllm.gpuAvailable');
    expect(
      screen.getByText('settings.ai.webllm.gpuAvailable').closest('[aria-busy]'),
    ).toHaveAttribute('aria-busy', 'false');
  });

  it('desktop: loading models marks the model list busy with a translated status', async () => {
    setDesktopRuntime(true);
    const load = deferred<string[]>();
    vi.mocked(listLocalBackendModels).mockReturnValueOnce(load.promise);
    const user = userEvent.setup();
    renderCard('ollama');
    await user.click(screen.getByRole('button', { name: 'settings.ai.loadModels' }));

    expect(screen.getByRole('status', { name: 'settings.ai.loadingModels' })).toBeTruthy();
    const list = screen.getByTestId('ollama-model-list');
    expect(list).toHaveAttribute('aria-busy', 'true');

    load.resolve(['llama3']);
    const chip = await screen.findByRole('button', { name: 'llama3' });
    expect(list).toHaveAttribute('aria-busy', 'false');
    expect(list.contains(chip)).toBe(true);
    expect(chip.className).toContain('min-h-touch');
  });

  it('desktop: the port scan marks its region busy with a translated status', async () => {
    setDesktopRuntime(true);
    const scan = deferred<Awaited<ReturnType<typeof scanLocalOpenAiCompatibleEndpoints>>>();
    vi.mocked(scanLocalOpenAiCompatibleEndpoints).mockReturnValueOnce(scan.promise);
    const user = userEvent.setup();
    renderCard('ollama');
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

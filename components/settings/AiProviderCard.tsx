import type { FC } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import type { LocalServerDiagnostic } from '../../services/aiProviderService';
import { isServerlessProxyCapable } from '../../services/deployTarget';
import { isTauriRuntime } from '../../services/tauriRuntime';
import type { AdvancedAiSettings, AIProvider } from '../../types';
import { Button } from '../ui/Button';
import { Card, CardContent, CardHeader } from '../ui/Card';
import { Spinner } from '../ui/Spinner';
import { AnthropicProviderFields } from './AnthropicProviderFields';
import {
  OnnxProviderFields,
  TransformersProviderFields,
  WebLlmProviderFields,
} from './BrowserRuntimeProviderFields';
import {
  GrokProviderFields,
  OpenAiProviderFields,
  type StoredApiKeyDraft,
  useStoredApiKeyDraft,
} from './CloudProviderFields';
import {
  type LocalEndpointScan,
  OllamaProviderFields,
  useLocalEndpointScan,
} from './OllamaProviderFields';
import { type ConnectionTestStatus, useAiProviderConnection } from './useAiProviderConnection';

interface AiProviderCardProps {
  advancedAi: AdvancedAiSettings;
  onAdvancedAiPatch: (patch: Partial<AdvancedAiSettings>) => void;
  onProviderChange: (p: AIProvider) => void;
  onModelSelect?: (model: string) => void;
  // QNBS-v3 (ADR-0017): opt-in feature flag — the Ollama section attempts a direct browser fetch
  // instead of requiring desktop when the user has separately configured OLLAMA_ORIGINS. Default
  // false so callers that don't pass it (e.g. older tests) keep today's desktop-only behavior.
  browserOllamaEnabled?: boolean;
}

const LocalServerDiagnosticPanel: FC<{ diagnostic: LocalServerDiagnostic }> = ({ diagnostic }) => {
  const { t } = useTranslation();
  const transportLabel =
    diagnostic.transport === 'tauri-http'
      ? t('settings.ai.localDiagnostic.tauriHttp')
      : t('settings.ai.localDiagnostic.browserFetch');

  return (
    <dl
      aria-label={t('settings.ai.localDiagnostic.title')}
      className="mt-3 grid gap-x-3 gap-y-1 text-xs text-[var(--sc-text-secondary)] sm:grid-cols-[auto_1fr]"
    >
      <dt className="font-medium text-[var(--sc-text-primary)]">
        {t('settings.ai.localDiagnostic.endpoint')}
      </dt>
      <dd className="break-all">{diagnostic.normalizedEndpoint}</dd>
      <dt className="font-medium text-[var(--sc-text-primary)]">
        {t('settings.ai.localDiagnostic.transport')}
      </dt>
      <dd>{transportLabel}</dd>
      <dt className="font-medium text-[var(--sc-text-primary)]">
        {t('settings.ai.localDiagnostic.models')}
      </dt>
      <dd>{diagnostic.modelNames.join(', ')}</dd>
    </dl>
  );
};

const NEUTRAL_STATUS_CLASS = 'bg-[var(--sc-surface-overlay)] text-[var(--sc-text-secondary)]';

const CONNECTION_STATUS_CLASS: Partial<Record<ConnectionTestStatus, string>> = {
  ok: 'bg-[var(--sc-success-bg)] text-[var(--sc-success-fg)]',
  error: 'bg-[var(--sc-danger-bg)] text-[var(--sc-danger-fg)]',
};

const CONNECTION_STATUS_LABEL_KEY: Record<ConnectionTestStatus, string> = {
  loading: 'settings.ai.providerStatusTesting',
  ok: 'settings.ai.providerStatusConnected',
  error: 'settings.ai.providerStatusDisconnected',
  idle: 'settings.ai.providerStatusNotTested',
};

const ProviderConnectionStatus: FC<{
  diagnostic: LocalServerDiagnostic | null;
  isOllamaUntestable: boolean;
  status: ConnectionTestStatus;
  testError: string;
}> = ({ diagnostic, isOllamaUntestable, status, testError }) => {
  const { t } = useTranslation();
  const statusClass = isOllamaUntestable
    ? NEUTRAL_STATUS_CLASS
    : (CONNECTION_STATUS_CLASS[status] ?? NEUTRAL_STATUS_CLASS);

  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-[var(--sc-text-secondary)]">
          {t('settings.ai.providerStatusLabel')}
        </span>
        <span
          role="status"
          aria-live="polite"
          aria-busy={!isOllamaUntestable && status === 'loading'}
          className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${statusClass}`}
        >
          {t(
            isOllamaUntestable
              ? 'settings.ai.providerStatusUnavailableBrowser'
              : CONNECTION_STATUS_LABEL_KEY[status],
          )}
        </span>
      </div>
      {!isOllamaUntestable && status === 'error' && testError && (
        <p className="text-xs text-[var(--sc-danger-fg)]">{testError}</p>
      )}
      {diagnostic && <LocalServerDiagnosticPanel diagnostic={diagnostic} />}
    </div>
  );
};

function getOllamaAvailability(
  provider: AIProvider,
  isDesktop: boolean,
  browserOllamaEnabled: boolean,
): { canAttemptOllama: boolean; ollamaUntestable: boolean } {
  const canAttemptOllama = isDesktop || browserOllamaEnabled;
  return {
    canAttemptOllama,
    ollamaUntestable: provider === 'ollama' && !canAttemptOllama,
  };
}

const PROVIDER_OPTIONS: { id: AIProvider; labelKey: string }[] = [
  { id: 'gemini', labelKey: 'settings.ai.provider.gemini' },
  { id: 'openai', labelKey: 'settings.ai.provider.openai' },
  { id: 'ollama', labelKey: 'settings.ai.provider.ollama' },
  { id: 'webllm', labelKey: 'settings.ai.providerWebllm' },
  { id: 'onnx', labelKey: 'settings.ai.providerOnnx' },
  { id: 'transformers', labelKey: 'settings.ai.providerTransformers' },
  { id: 'anthropic', labelKey: 'settings.ai.provider.anthropic' },
  { id: 'grok', labelKey: 'settings.ai.provider.grok' },
];

const ProviderPicker: FC<{ provider: AIProvider; onSelect: (id: AIProvider) => void }> = ({
  provider,
  onSelect,
}) => {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
      {PROVIDER_OPTIONS.map((p) => (
        <button
          type="button"
          key={p.id}
          onClick={() => onSelect(p.id)}
          aria-pressed={provider === p.id}
          className={`min-h-touch px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${provider === p.id ? 'bg-[var(--sc-accent)] border-[var(--sc-accent)] text-[var(--sc-text-on-accent)]' : 'border-[var(--sc-border-subtle)] text-[var(--sc-text-secondary)] hover:border-[var(--border-interactive)]'}`}
        >
          {t(p.labelKey)}
        </button>
      ))}
    </div>
  );
};

/** Everything a provider's settings block may need; each block takes only its part. */
interface ProviderFieldsContext {
  advancedAi: AdvancedAiSettings;
  onAdvancedAiPatch: (patch: Partial<AdvancedAiSettings>) => void;
  onModelSelect?: ((model: string) => void) | undefined;
  isDesktop: boolean;
  isAnthropicProxyCapableWeb: boolean;
  browserOllamaEnabled: boolean;
  canAttemptOllama: boolean;
  keys: Record<'openai' | 'grok' | 'anthropic', StoredApiKeyDraft>;
  scan: LocalEndpointScan;
  connection: ReturnType<typeof useAiProviderConnection>;
}

const GeminiNotice: FC = () => {
  const { t } = useTranslation();
  return (
    <div className="p-3 rounded-lg bg-[var(--sc-surface-raised)] text-sm text-[var(--sc-text-secondary)]">
      {t('settings.ai.geminiSelected')}
    </div>
  );
};

// QNBS-v3 (#1439): one settings block per provider, chosen by lookup instead of a chain of `provider === …` conditionals; a provider without an entry (e.g. openrouter) renders none, as before.
const PROVIDER_FIELDS: Partial<Record<AIProvider, FC<ProviderFieldsContext>>> = {
  gemini: () => <GeminiNotice />,
  openai: (c) => (
    <OpenAiProviderFields
      apiKey={c.keys.openai}
      advancedAi={c.advancedAi}
      onAdvancedAiPatch={c.onAdvancedAiPatch}
    />
  ),
  grok: (c) => (
    <GrokProviderFields
      apiKey={c.keys.grok}
      advancedAi={c.advancedAi}
      onModelSelect={c.onModelSelect}
    />
  ),
  ollama: (c) => (
    <OllamaProviderFields
      isDesktop={c.isDesktop}
      browserOllamaEnabled={c.browserOllamaEnabled}
      canAttemptOllama={c.canAttemptOllama}
      advancedAi={c.advancedAi}
      onAdvancedAiPatch={c.onAdvancedAiPatch}
      isLoadingModels={c.connection.isLoadingModels}
      modelLoadOutcome={c.connection.modelLoadOutcome}
      onLoadModels={c.connection.loadModels}
      ollamaModels={c.connection.ollamaModels}
      onModelSelect={c.onModelSelect}
      scan={c.scan}
    />
  ),
  webllm: (c) => (
    <WebLlmProviderFields
      gpuInfo={c.connection.gpuInfo}
      isProbingGpu={c.connection.isProbingGpu}
      model={c.advancedAi.model}
      onModelSelect={c.onModelSelect}
    />
  ),
  onnx: (c) => <OnnxProviderFields model={c.advancedAi.model} onModelSelect={c.onModelSelect} />,
  transformers: (c) => (
    <TransformersProviderFields model={c.advancedAi.model} onModelSelect={c.onModelSelect} />
  ),
  // QNBS-v3 (ADR-0016): see AnthropicProviderFields.tsx — extracted to keep this component's cognitive complexity under the Biome gate.
  anthropic: (c) => (
    <AnthropicProviderFields
      isDesktop={c.isDesktop}
      isProxyCapableWeb={c.isAnthropicProxyCapableWeb}
      anthropicKey={c.keys.anthropic.value}
      onAnthropicKeyChange={c.keys.anthropic.setValue}
      isSavingAnthropicKey={c.keys.anthropic.isSaving}
      onSaveAnthropicKey={c.keys.anthropic.save}
      model={c.advancedAi.model}
      onModelSelect={c.onModelSelect}
    />
  ),
};

// QNBS-v3 (#266 review, ADR-0017): in the plain PWA the ollama test would re-create CORS noise — the banner + CTA above is the only actionable path there. The browserOllamaEnabled opt-in widens this the same way it widens the auto-probe. Success/error text lives only in ProviderConnectionStatus.
const ConnectionTestButton: FC<{ isTesting: boolean; isBlocked: boolean; onTest: () => void }> = ({
  isTesting,
  isBlocked,
  onTest,
}) => {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-3 pt-1">
      <Button onClick={onTest} disabled={isTesting || isBlocked} variant="secondary">
        {isTesting ? (
          <Spinner className="w-4 h-4" label={t('settings.ai.providerStatusTesting')} />
        ) : (
          t('settings.ai.testConnection')
        )}
      </Button>
    </div>
  );
};

export const AiProviderCard: FC<AiProviderCardProps> = ({
  advancedAi,
  onAdvancedAiPatch,
  onProviderChange,
  onModelSelect,
  browserOllamaEnabled = false,
}) => {
  const { t } = useTranslation();
  const provider = advancedAi.provider;
  // QNBS-v3 (T0): canonical detection (`__TAURI_INTERNALS__`-aware); `__TAURI__` alone read as web
  // in the real desktop shell, hiding desktop-only provider affordances.
  const isDesktop = isTauriRuntime();
  // QNBS-v3 (ADR-0016 Track B): web/PWA Claude support depends on api/claude-proxy existing on the
  // deployment — Vercel/Cloudflare Pages can host it, GitHub Pages (static-only) never can.
  const isAnthropicProxyCapableWeb = !isDesktop && isServerlessProxyCapable();
  // QNBS-v3 (ADR-0017): the opt-in flag widens Ollama testability to the browser — everywhere else
  // in this component that gated Ollama purely on isDesktop now also accepts this flag.
  // QNBS-v3: for Ollama when neither desktop nor the browser opt-in applies, the auto-test effect
  // and the manual "Test connection" button are both disabled (see below) — testStatus can never
  // leave 'idle' here, so the generic status badge must not render its idle→"Ready" label, which
  // would misleadingly imply a verified connection next to the "desktop app required" banner.
  const { canAttemptOllama, ollamaUntestable } = getOllamaAvailability(
    provider,
    isDesktop,
    browserOllamaEnabled,
  );
  const openAiKey = useStoredApiKeyDraft('openai');
  // QNBS-v3: Grok's own key input state, mirroring OpenAI's pattern above.
  const grokKey = useStoredApiKeyDraft('grok');
  const anthropicKey = useStoredApiKeyDraft('anthropic');
  const localEndpointScan = useLocalEndpointScan(onAdvancedAiPatch);
  const connection = useAiProviderConnection({ advancedAi, browserOllamaEnabled, isDesktop });
  const ProviderFields = PROVIDER_FIELDS[provider];

  return (
    <Card>
      <CardHeader>
        <h2 className="text-xl font-semibold text-[var(--sc-text-primary)]">
          {t('settings.ai.providerTitle')}
        </h2>
        <p className="text-sm text-[var(--sc-text-muted)] mt-1">
          {t('settings.ai.providerDescription')}
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        <ProviderPicker
          provider={provider}
          onSelect={(id) => {
            onProviderChange(id);
            connection.setTestStatus('idle');
          }}
        />

        <ProviderConnectionStatus
          diagnostic={connection.visibleLocalDiagnostic}
          isOllamaUntestable={ollamaUntestable}
          status={connection.testStatus}
          testError={connection.testError}
        />

        {ProviderFields && (
          <ProviderFields
            advancedAi={advancedAi}
            onAdvancedAiPatch={onAdvancedAiPatch}
            onModelSelect={onModelSelect}
            isDesktop={isDesktop}
            isAnthropicProxyCapableWeb={isAnthropicProxyCapableWeb}
            browserOllamaEnabled={browserOllamaEnabled}
            canAttemptOllama={canAttemptOllama}
            keys={{ openai: openAiKey, grok: grokKey, anthropic: anthropicKey }}
            scan={localEndpointScan}
            connection={connection}
          />
        )}

        {provider !== 'gemini' && (
          <ConnectionTestButton
            isTesting={connection.testStatus === 'loading'}
            isBlocked={provider === 'ollama' && !canAttemptOllama}
            onTest={connection.runTest}
          />
        )}
      </CardContent>
    </Card>
  );
};

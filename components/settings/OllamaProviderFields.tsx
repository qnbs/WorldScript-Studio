import type { FC } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import { LOCAL_BACKEND_PRESET_DEFAULT_URL } from '../../services/ai/localBackendPresets';
import {
  type LocalEndpointScanResult,
  scanLocalOpenAiCompatibleEndpoints,
} from '../../services/aiProviderService';
import type { AdvancedAiSettings, LocalBackendPreset } from '../../types';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { Spinner } from '../ui/Spinner';
import type { ModelLoadOutcome } from './useAiProviderConnection';

// QNBS-v3 (#1439): the Ollama/local-backend block of AiProviderCard, extracted unchanged so the card's render body stays reviewable; state that the card's connection-context reset clears (model list, loading flag) stays in the card and arrives as props.

const LOCAL_BACKEND_PRESET_OPTIONS: { id: LocalBackendPreset; labelKey: string }[] = [
  { id: 'ollama_default', labelKey: 'settings.ai.preset.ollamaDefault' },
  { id: 'lm_studio', labelKey: 'settings.ai.preset.lmStudio' },
  { id: 'vllm', labelKey: 'settings.ai.preset.vllm' },
  { id: 'custom', labelKey: 'settings.ai.preset.custom' },
];

const SCAN_STATE_BADGE_CLASS: Partial<Record<LocalEndpointScanResult['state'], string>> = {
  ok: 'bg-[var(--sc-success-bg)] text-[var(--sc-success-fg)]',
  unreachable: 'bg-[var(--sc-danger-bg)] text-[var(--sc-danger-fg)]',
};

/** Success for a reachable endpoint, danger when unreachable, warning for timeout and HTTP errors. */
export function scanStateBadgeClass(state: LocalEndpointScanResult['state']): string {
  return SCAN_STATE_BADGE_CLASS[state] ?? 'bg-[var(--sc-warning-bg)] text-[var(--sc-warning-fg)]';
}

const SCAN_STATE_LABEL_KEY: Record<LocalEndpointScanResult['state'], string> = {
  ok: 'settings.ai.scanOk',
  unreachable: 'settings.ai.scanNo',
  timeout: 'settings.ai.scanStateTimeout',
  http: 'settings.ai.scanStateHttp',
};

/** The translated state of one scanned endpoint; an HTTP answer also names its status code. */
export function scanStateLabel(
  row: Pick<LocalEndpointScanResult, 'state' | 'status'>,
  t: (key: string) => string,
): string {
  const label = t(SCAN_STATE_LABEL_KEY[row.state]);
  return row.state === 'http' && row.status ? `${label} (${row.status})` : label;
}

export interface LocalEndpointScan {
  busy: boolean;
  /** True when the last scan rejected; its rows are then cleared instead of shown stale. */
  failed: boolean;
  rows: LocalEndpointScanResult[];
  run: () => Promise<void>;
  adoptUrl: (baseUrl: string) => void;
}

/**
 * Desktop port scan for local OpenAI-compatible servers. Lives in the card (not in the fields
 * component) so its rows survive a provider switch exactly as before the extraction.
 */
export function useLocalEndpointScan(
  onAdvancedAiPatch: (patch: Partial<AdvancedAiSettings>) => void,
): LocalEndpointScan {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [rows, setRows] = useState<LocalEndpointScanResult[]>([]);
  // QNBS-v3 (#1452): monotonic request id prevents overlapping or post-unmount scans from clobbering newer results or busy state.
  const scanRequestIdRef = useRef(0);

  useEffect(
    () => () => {
      scanRequestIdRef.current += 1;
    },
    [],
  );

  const run = useCallback(async () => {
    const requestId = ++scanRequestIdRef.current;
    setBusy(true);
    setFailed(false);
    setRows([]);
    try {
      const nextRows = await scanLocalOpenAiCompatibleEndpoints();
      if (scanRequestIdRef.current === requestId) setRows(nextRows);
    } catch {
      // QNBS-v3 (#1452): each endpoint's own errors become rows; only an unexpected rejection lands here, announced instead of escaping as an unhandled rejection from the click handler.
      if (scanRequestIdRef.current === requestId) setFailed(true);
    } finally {
      if (scanRequestIdRef.current === requestId) setBusy(false);
    }
  }, []);

  // QNBS-v3 (#266): one-click adopt of a discovered server URL (+ matching preset when known).
  const adoptUrl = useCallback(
    (baseUrl: string) => {
      const presetEntry = (
        Object.entries(LOCAL_BACKEND_PRESET_DEFAULT_URL) as [LocalBackendPreset, string][]
      ).find(([preset, url]) => preset !== 'custom' && url === baseUrl);
      onAdvancedAiPatch({
        ollamaBaseUrl: baseUrl,
        localBackendPreset: presetEntry ? presetEntry[0] : 'custom',
      });
    },
    [onAdvancedAiPatch],
  );

  return { busy, failed, rows, run, adoptUrl };
}

interface OllamaProviderFieldsProps {
  isDesktop: boolean;
  browserOllamaEnabled: boolean;
  canAttemptOllama: boolean;
  advancedAi: AdvancedAiSettings;
  onAdvancedAiPatch: (patch: Partial<AdvancedAiSettings>) => void;
  isLoadingModels: boolean;
  modelLoadOutcome: ModelLoadOutcome;
  onLoadModels: () => void;
  ollamaModels: string[];
  onModelSelect?: ((model: string) => void) | undefined;
  scan: LocalEndpointScan;
}

const OllamaAccessNotice: FC<{ isDesktop: boolean; browserOllamaEnabled: boolean }> = ({
  isDesktop,
  browserOllamaEnabled,
}) => {
  const { t } = useTranslation();
  return (
    <>
      {!isDesktop && !browserOllamaEnabled && (
        // QNBS-v3 (#266): quiet banner instead of CORS console noise — the PWA never auto-probes localhost, so this is the only place the restriction surfaces.
        <div className="p-3 rounded-lg bg-[var(--sc-warning-bg)] border border-[var(--sc-warning-border)] text-sm text-[var(--sc-warning-fg)] space-y-2">
          <p className="font-semibold flex items-center gap-1">
            <Icon name="warning" size="sm" aria-hidden="true" />
            {t('settings.ai.ollamaDesktopOnlyTitle')}
          </p>
          <p>{t('settings.ai.ollamaDesktopOnlyBody')}</p>
          <a
            href="https://github.com/qnbs/WorldScript-Studio/releases"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 hover:opacity-80"
          >
            <Icon name="download" size="sm" aria-hidden="true" />
            {t('settings.ai.downloadDesktopCta')}
          </a>
        </div>
      )}
      {!isDesktop && browserOllamaEnabled && (
        // QNBS-v3 (ADR-0017): the "technically: yes" opt-in path — direct browser fetch works only if the user's own Ollama server was started with OLLAMA_ORIGINS covering this exact origin. Not a proxy, not a bypass; same real-CORS model NovelCrafter's browser-Ollama support uses. Command is computed from the current origin so it's always correct for this deployment, not a guessed/generic one.
        <div className="p-3 rounded-lg border border-[var(--sc-info-fg)]/30 bg-[var(--sc-info-bg)] text-sm text-[var(--sc-info-fg)] space-y-2">
          <p className="font-semibold flex items-center gap-1">
            <Icon name="info" size="sm" aria-hidden="true" />
            {t('settings.ai.ollamaBrowserOptInTitle')}
          </p>
          <p>{t('settings.ai.ollamaBrowserOptInBody')}</p>
          <code className="block rounded bg-[var(--sc-surface-overlay)] px-2 py-1 font-mono text-xs overflow-x-auto text-[var(--sc-text-primary)]">
            OLLAMA_ORIGINS={window.location.origin} ollama serve
          </code>
        </div>
      )}
      {isDesktop && (
        <p className="text-xs text-[var(--sc-success-fg)]/90">
          {t('settings.ai.ollamaTauriBypass')}
        </p>
      )}
    </>
  );
};

const LocalBackendPresetSelect: FC<{
  advancedAi: AdvancedAiSettings;
  onAdvancedAiPatch: (patch: Partial<AdvancedAiSettings>) => void;
}> = ({ advancedAi, onAdvancedAiPatch }) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-1">
      <label
        htmlFor="local-backend-preset"
        className="text-sm font-medium text-[var(--sc-text-secondary)] block"
      >
        {t('settings.ai.localBackendPreset')}
      </label>
      <Select
        id="local-backend-preset"
        value={advancedAi.localBackendPreset}
        onChange={(v) => {
          const preset = v as LocalBackendPreset;
          const url =
            preset === 'custom'
              ? advancedAi.ollamaBaseUrl
              : LOCAL_BACKEND_PRESET_DEFAULT_URL[preset];
          onAdvancedAiPatch({ localBackendPreset: preset, ollamaBaseUrl: url });
        }}
        options={LOCAL_BACKEND_PRESET_OPTIONS.map((o) => ({ value: o.id, label: t(o.labelKey) }))}
      />
    </div>
  );
};

const LocalEndpointScanPanel: FC<{ scan: LocalEndpointScan }> = ({ scan }) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-2" aria-busy={scan.busy}>
      <Button
        type="button"
        onClick={() => void scan.run()}
        disabled={scan.busy}
        variant="secondary"
        aria-label={t('settings.ai.scanLocalPorts')}
      >
        {scan.busy ? (
          <Spinner className="w-4 h-4" label={t('settings.ai.scanningPorts')} />
        ) : (
          t('settings.ai.scanLocalPorts')
        )}
      </Button>
      {/* QNBS-v3 (#1452): the live region stays mounted across scans; one created together with its rows is not reliably announced. */}
      <div aria-live="polite" data-testid="local-scan-results">
        {scan.failed && (
          <p className="text-xs text-[var(--sc-danger-fg)]">{t('settings.ai.scanFailed')}</p>
        )}
        <ul className="text-xs text-[var(--sc-text-muted)] space-y-1">
          {scan.rows.map((row) => (
            <li key={row.baseUrl} className="flex items-center gap-2 flex-wrap">
              <span>
                {t(row.labelKey)} — {row.baseUrl}
              </span>
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 font-semibold ${scanStateBadgeClass(row.state)}`}
              >
                {scanStateLabel(row, t)}
              </span>
              {row.ok && (
                <button
                  type="button"
                  onClick={() => scan.adoptUrl(row.baseUrl)}
                  className="min-h-touch px-2 py-1 underline underline-offset-2 text-[var(--sc-accent)] hover:opacity-80"
                >
                  {t('settings.ai.scanUseUrl')}
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

/** The announced result of a model load: how many models, none, or a failure. */
export function modelLoadStatusKey(outcome: ModelLoadOutcome, count: number): string | null {
  if (outcome === 'failed') return 'settings.ai.modelsLoadFailed';
  if (outcome === 'idle') return null;
  return count > 0 ? 'settings.ai.modelsFound' : 'settings.ai.modelsEmpty';
}

const ModelLoadStatus: FC<{ outcome: ModelLoadOutcome; count: number }> = ({ outcome, count }) => {
  const { t } = useTranslation();
  const key = modelLoadStatusKey(outcome, count);
  if (!key) return null;
  const tone = outcome === 'failed' ? 'text-[var(--sc-danger-fg)]' : 'text-[var(--sc-text-muted)]';
  return <p className={`text-xs ${tone}`}>{t(key, { count: String(count) })}</p>;
};

const OllamaModelChips: FC<{
  models: string[];
  selectedModel: string;
  onModelSelect?: ((model: string) => void) | undefined;
}> = ({ models, selectedModel, onModelSelect }) => {
  const { t } = useTranslation();
  if (models.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="text-xs text-[var(--sc-text-muted)]">{t('settings.ai.ollamaModelHint')}</p>
      <div className="flex flex-wrap gap-1">
        {models.map((m) => (
          <button
            type="button"
            key={m}
            aria-pressed={selectedModel === `ollama/${m}`}
            onClick={() => onModelSelect?.(`ollama/${m}`)}
            className="min-h-touch px-2 py-1 text-xs rounded-full bg-[var(--sc-surface-overlay)] text-[var(--sc-text-secondary)] hover:bg-[var(--sc-accent)] hover:text-[var(--sc-text-on-accent)] transition-colors"
          >
            {m}
          </button>
        ))}
      </div>
    </div>
  );
};

export const OllamaProviderFields: FC<OllamaProviderFieldsProps> = ({
  isDesktop,
  browserOllamaEnabled,
  canAttemptOllama,
  advancedAi,
  onAdvancedAiPatch,
  isLoadingModels,
  modelLoadOutcome,
  onLoadModels,
  ollamaModels,
  onModelSelect,
  scan,
}) => {
  const { t } = useTranslation();
  const ollamaBaseUrl = advancedAi.ollamaBaseUrl;

  return (
    <div className="space-y-3">
      <OllamaAccessNotice isDesktop={isDesktop} browserOllamaEnabled={browserOllamaEnabled} />
      <LocalBackendPresetSelect advancedAi={advancedAi} onAdvancedAiPatch={onAdvancedAiPatch} />
      <label
        htmlFor="ollama-server-url"
        className="text-sm font-medium text-[var(--sc-text-secondary)] block"
      >
        {t('settings.ai.ollamaServerUrl')}
      </label>
      <div className="flex gap-2">
        <Input
          id="ollama-server-url"
          placeholder="http://localhost:11434"
          value={ollamaBaseUrl}
          // QNBS-v3: editing the URL must not silently reassign the protocol — a native-Ollama user pointing at a non-default host/port (e.g. a LAN server) previously had their preset force-switched to 'custom', which routes every request through the OpenAI-compatible protocol instead of native Ollama and breaks all completions. Protocol selection stays explicit via the preset dropdown above.
          onChange={(e) => onAdvancedAiPatch({ ollamaBaseUrl: e.target.value })}
          className="flex-1 font-mono text-sm"
        />
        <Button
          onClick={onLoadModels}
          disabled={isLoadingModels || !canAttemptOllama}
          variant="secondary"
        >
          {isLoadingModels ? (
            <Spinner className="w-4 h-4" label={t('settings.ai.loadingModels')} />
          ) : (
            t('settings.ai.loadModels')
          )}
        </Button>
      </div>
      {isDesktop && <LocalEndpointScanPanel scan={scan} />}
      {/* QNBS-v3 (#1452): a persistent live region, so the model list that a load fills in is announced and its busy state exposed. */}
      <div aria-busy={isLoadingModels} aria-live="polite" data-testid="ollama-model-list">
        <ModelLoadStatus outcome={modelLoadOutcome} count={ollamaModels.length} />
        <OllamaModelChips
          models={ollamaModels}
          selectedModel={advancedAi.model}
          onModelSelect={onModelSelect}
        />
      </div>
      <p className="text-xs text-[var(--sc-text-muted)]">{t('settings.ai.ollamaHint')}</p>
    </div>
  );
};

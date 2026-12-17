import { ONNX_SUPPORTED_MODELS, WEBLLM_SUPPORTED_MODELS } from '@domain/ai-core';
import type { FC } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import type { WebGpuAdapterInfo } from '../../services/ai/webGpuDetectorService';
import { Select } from '../ui/Select';
import { Spinner } from '../ui/Spinner';

// QNBS-v3 (#1439): the in-browser runtime blocks (WebLLM, ONNX, Transformers.js) of AiProviderCard, extracted unchanged so the card's render body stays reviewable.

type ModelSelectHandler = ((model: string) => void) | undefined;

const GPU_STATUS_BADGE_CLASS: Partial<Record<WebGpuAdapterInfo['status'], string>> = {
  available: 'bg-[var(--sc-success-bg)] text-[var(--sc-success-fg)]',
  unavailable: 'bg-[var(--sc-danger-bg)] text-[var(--sc-danger-fg)]',
};

/** Success when WebGPU is available, danger when it is not, warning while inconclusive. */
export function gpuStatusBadgeClass(status: WebGpuAdapterInfo['status']): string {
  return GPU_STATUS_BADGE_CLASS[status] ?? 'bg-[var(--sc-warning-bg)] text-[var(--sc-warning-fg)]';
}

const GPU_STATUS_LABEL_KEY: Record<WebGpuAdapterInfo['status'], string> = {
  available: 'settings.ai.webllm.gpuAvailable',
  unavailable: 'settings.ai.webllm.gpuUnavailable',
  unknown: 'settings.ai.webllm.gpuUnknown',
};

const VRAM_TIER_LABEL_KEY: Record<NonNullable<WebGpuAdapterInfo['vramTier']>, string> = {
  high: 'settings.ai.webllm.vramTier.high',
  medium: 'settings.ai.webllm.vramTier.medium',
  low: 'settings.ai.webllm.vramTier.low',
};

export const WebLlmProviderFields: FC<{
  gpuInfo: WebGpuAdapterInfo;
  isProbingGpu: boolean;
  model: string;
  onModelSelect?: ModelSelectHandler;
}> = ({ gpuInfo, isProbingGpu, model, onModelSelect }) => {
  const { t } = useTranslation();
  return (
    <div className="p-3 rounded-lg bg-[var(--sc-surface-raised)] border border-[var(--sc-border-subtle)] text-sm text-[var(--sc-text-secondary)] space-y-3">
      <p>{t('settings.ai.webllmHint')}</p>

      {/* GPU status badge */}
      {/* QNBS-v3 (#1452): one live region spans the probe and its result; the result badge alone was mounted only after the probe and not reliably announced. */}
      <div
        className="flex items-center gap-2"
        aria-busy={isProbingGpu}
        aria-live="polite"
        data-testid="webgpu-status"
      >
        <span className="font-medium">{t('settings.ai.webllm.gpuStatus')}:</span>
        {isProbingGpu ? (
          <Spinner className="w-3 h-3" label={t('settings.ai.webllm.gpuChecking')} />
        ) : (
          <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${gpuStatusBadgeClass(gpuInfo.status)}`}
          >
            {t(GPU_STATUS_LABEL_KEY[gpuInfo.status])}
          </span>
        )}
      </div>

      {/* Adapter info when available */}
      {gpuInfo.adapterDescription && (
        <p className="text-xs text-[var(--sc-text-muted)]">
          {t('settings.ai.webllm.adapterLabel')}: {gpuInfo.adapterDescription}
          {gpuInfo.vramTier && (
            <>
              {' '}
              · {t('settings.ai.webllm.vramLabel')}: {t(VRAM_TIER_LABEL_KEY[gpuInfo.vramTier])}
            </>
          )}
        </p>
      )}

      {/* WebLLM model selector */}
      <div className="space-y-1">
        <label
          htmlFor="webllm-model-select"
          className="text-xs font-medium text-[var(--sc-text-muted)] block"
        >
          {t('settings.ai.webllm.modelSelect')}
        </label>
        <Select
          id="webllm-model-select"
          ariaLabel={t('settings.ai.webllm.modelSelectAriaLabel')}
          value={model}
          onChange={(v) => onModelSelect?.(v)}
          placeholder={t('settings.ai.webllm.modelSelect')}
          options={WEBLLM_SUPPORTED_MODELS.map((m) => ({ value: m.id, label: m.label }))}
        />
      </div>

      <p className="text-xs text-[var(--sc-text-muted)]">{t('settings.ai.webllm.fallbackChain')}</p>
      <p className="text-xs text-[var(--sc-text-muted)]">{t('settings.ai.webllm.tabLeaderNote')}</p>
    </div>
  );
};

export const OnnxProviderFields: FC<{ model: string; onModelSelect?: ModelSelectHandler }> = ({
  model,
  onModelSelect,
}) => {
  const { t } = useTranslation();
  return (
    // QNBS-v3: ONNX is now a selectable primary provider — WASM path, no API key needed.
    <div className="p-3 rounded-lg bg-[var(--sc-surface-raised)] border border-[var(--sc-border-subtle)] text-sm text-[var(--sc-text-secondary)] space-y-3">
      <p>{t('settings.ai.onnx.wasmNote')}</p>
      <div className="space-y-1">
        <label
          htmlFor="onnx-model-select"
          className="text-xs font-medium text-[var(--sc-text-muted)] block"
        >
          {t('settings.ai.onnx.modelSelect')}
        </label>
        <Select
          id="onnx-model-select"
          ariaLabel={t('settings.ai.onnx.modelSelect')}
          value={model}
          onChange={(v) => onModelSelect?.(v)}
          options={ONNX_SUPPORTED_MODELS.map((m) => ({ value: m.id, label: m.label }))}
        />
      </div>
    </div>
  );
};

export const TransformersProviderFields: FC<{
  model: string;
  onModelSelect?: ModelSelectHandler;
}> = ({ model, onModelSelect }) => {
  const { t } = useTranslation();
  return (
    // QNBS-v3: Transformers.js runs any Xenova-compatible HuggingFace model via WASM/WebGPU.
    <div className="p-3 rounded-lg bg-[var(--sc-surface-raised)] border border-[var(--sc-border-subtle)] text-sm text-[var(--sc-text-secondary)] space-y-3">
      <p>{t('settings.ai.transformers.hint')}</p>
      <div className="space-y-1">
        <label
          htmlFor="transformers-model-id"
          className="text-xs font-medium text-[var(--sc-text-muted)] block"
        >
          {t('settings.ai.transformers.modelId')}
        </label>
        <input
          id="transformers-model-id"
          type="text"
          className="w-full rounded-lg border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-overlay)] px-3 py-2 text-sm text-[var(--sc-text-primary)] font-mono focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)] focus-visible:outline-none"
          placeholder="Xenova/distilgpt2"
          value={model}
          onChange={(e) => onModelSelect?.(e.target.value)}
        />
        <p className="text-xs text-[var(--sc-text-muted)]">
          {t('settings.ai.transformers.wasmNote')}
        </p>
      </div>
    </div>
  );
};

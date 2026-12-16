// QNBS-v3 (#1402): the only UI that downloads the semantic search model; size and source show before the click.
import type { FC } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppDispatch } from '../../app/hooks';
import { semanticSearchModelReady } from '../../app/localAiActions';
import { useAnnounce } from '../../contexts/LiveRegionContext';
import { useTranslation } from '../../hooks/useTranslation';
import {
  downloadEmbeddingModel,
  EMBEDDING_MODEL_DOWNLOAD_MB,
  EMBEDDING_MODEL_SOURCE,
  isEmbeddingModelDownloaded,
} from '../../services/ai/localEmbeddingService';
import { logger } from '../../services/logger';
import { Card, CardContent, CardHeader } from '../ui/Card';

type ModelStatus = 'checking' | 'missing' | 'ready';

export interface SemanticSearchModelCardProps {
  /** The section's model-cache estimate; a new one (after a download or "Clear local models") re-checks the cache. */
  readonly storageEstimate?: { readonly modelCacheCount: number } | null;
  /** True while another operation (clearing the model cache) must not overlap a download. */
  readonly disabled?: boolean;
  /** Reports whether a download is running, so the caller can lock out clearing the cache. */
  readonly onBusyChange?: (busy: boolean) => void;
}

const BUTTON_CLASS =
  'rounded-lg border border-[var(--sc-border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--sc-text-secondary)] hover:bg-[var(--sc-surface-overlay)] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)]';

function useModelStatus(storageEstimate: SemanticSearchModelCardProps['storageEstimate']) {
  const [status, setStatus] = useState<ModelStatus>('checking');
  // QNBS-v3: monotonic request id — an older, slower cache check must not overwrite a newer one.
  const requestId = useRef(0);
  // QNBS-v3: only the newest check sets the shown status, but every caller gets its own cache result.
  const refresh = useCallback(async (): Promise<ModelStatus> => {
    const id = ++requestId.current;
    const next: ModelStatus = (await isEmbeddingModelDownloaded()) ? 'ready' : 'missing';
    if (id === requestId.current) setStatus(next);
    return next;
  }, []);
  useEffect(() => {
    // QNBS-v3: no model cache bucket at all means nothing to look up; an older check in flight is invalidated.
    if (storageEstimate?.modelCacheCount === 0) {
      requestId.current += 1;
      setStatus('missing');
      return;
    }
    void refresh();
  }, [refresh, storageEstimate]);
  return { status, refresh };
}

const STATUS_KEY: Record<ModelStatus, string> = {
  checking: 'settings.ai.localAi.semanticStatusChecking',
  missing: 'settings.ai.localAi.semanticStatusMissing',
  ready: 'settings.ai.localAi.semanticStatusReady',
};

interface DownloadState {
  /** Fraction 0–1 while a download runs; null otherwise. */
  readonly fraction: number | null;
  readonly failed: boolean;
  readonly start: () => void;
  readonly cancel: () => void;
}

type AttemptOutcome = 'done' | 'cancelled' | 'error';

async function attemptDownload(
  controller: AbortController,
  onProgress: (fraction: number) => void,
): Promise<AttemptOutcome> {
  try {
    await downloadEmbeddingModel({ signal: controller.signal, onProgress });
    return 'done';
  } catch (err) {
    if (controller.signal.aborted) return 'cancelled';
    logger.warn('SemanticSearchModelCard: download failed', { err: String(err) });
    return 'error';
  }
}

function useSemanticModelDownload(
  settle: () => Promise<boolean>,
  onBusyChange: ((busy: boolean) => void) | undefined,
): DownloadState {
  const { t } = useTranslation();
  const announce = useAnnounce();
  const [fraction, setFraction] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  const onBusyChangeRef = useRef(onBusyChange);
  useEffect(() => {
    onBusyChangeRef.current = onBusyChange;
  }, [onBusyChange]);

  // QNBS-v3: leaving the section cancels a running download, as the WebLLM model manager does.
  useEffect(() => () => controllerRef.current?.abort(), []);

  const run = useCallback(async () => {
    const controller = new AbortController();
    controllerRef.current = controller;
    setFailed(false);
    setFraction(0);
    onBusyChangeRef.current?.(true);
    try {
      const outcome = await attemptDownload(controller, setFraction);
      if (outcome === 'cancelled')
        announce(t('settings.ai.localAi.semanticCancelledAnnounce'), 'polite');
      // QNBS-v3: busy (and the Cancel button) last through the cache check, so no second attempt interleaves.
      const ready = await settle();
      // QNBS-v3: the last announcement always matches the verified cache, whatever the attempt reported.
      const failedNow = !ready && outcome !== 'cancelled';
      setFailed(failedNow);
      if (ready) announce(t('settings.ai.localAi.semanticReadyAnnounce'), 'polite');
      else if (failedNow) announce(t('settings.ai.localAi.semanticDownloadFailed'), 'polite');
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
      setFraction(null);
      onBusyChangeRef.current?.(false);
    }
  }, [announce, settle, t]);

  const start = useCallback(() => void run(), [run]);
  const cancel = useCallback(() => controllerRef.current?.abort(), []);
  return { fraction, failed, start, cancel };
}

interface ActionsProps {
  readonly status: ModelStatus;
  readonly download: DownloadState;
  readonly disabled: boolean;
}

// QNBS-v3: one button switches between Download and Cancel, so keyboard focus survives the start of a download.
const SemanticModelActions: FC<ActionsProps> = ({ status, download, disabled }) => {
  const { t, formatNumber } = useTranslation();
  const downloading = download.fraction !== null;
  if (!downloading && status !== 'missing') return null;
  const percent = Math.round((download.fraction ?? 0) * 100);
  return (
    <>
      {downloading && (
        <progress
          className="mt-2 h-2 w-full"
          max={100}
          value={percent}
          aria-label={t('settings.ai.localAi.semanticProgressLabel', {
            percent: formatNumber(percent),
          })}
        />
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className={BUTTON_CLASS}
          disabled={!downloading && disabled}
          onClick={downloading ? download.cancel : download.start}
        >
          {t(
            downloading
              ? 'settings.ai.localAi.semanticCancelButton'
              : 'settings.ai.localAi.semanticDownloadButton',
          )}
        </button>
      </div>
    </>
  );
};

function ownsFocus(actions: HTMLElement | null): boolean {
  return actions?.contains(document.activeElement) ?? false;
}

/** True unless the user moved focus to another control while the cache check ran. */
function focusIsFree(actions: HTMLElement | null): boolean {
  const active = document.activeElement;
  return active === null || active === document.body || ownsFocus(actions);
}

export const SemanticSearchModelCard: FC<SemanticSearchModelCardProps> = ({
  storageEstimate,
  disabled = false,
  onBusyChange,
}) => {
  const { t, formatNumber } = useTranslation();
  const { status, refresh } = useModelStatus(storageEstimate);
  const dispatch = useAppDispatch();
  const statusRef = useRef<HTMLParagraphElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  // QNBS-v3: a finished download removes the focused button; focus then moves to the status line instead of the page.
  // QNBS-v3: a complete cache after any download attempt (even a cancelled one) rebuilds the open project's index.
  const settle = useCallback(async () => {
    const hadFocus = ownsFocus(actionsRef.current);
    const next = await refresh();
    if (next !== 'ready') return false;
    dispatch(semanticSearchModelReady());
    if (hadFocus && focusIsFree(actionsRef.current)) statusRef.current?.focus();
    return true;
  }, [dispatch, refresh]);
  const download = useSemanticModelDownload(settle, onBusyChange);

  return (
    <Card>
      <CardHeader>
        <h3 className="text-base font-semibold text-[var(--sc-text-primary)]">
          {t('settings.ai.localAi.semanticTitle')}
        </h3>
        <p className="mt-1 text-sm text-[var(--sc-text-secondary)]">
          {t('settings.ai.localAi.semanticDescription')}
        </p>
      </CardHeader>
      <CardContent>
        <p
          ref={statusRef}
          tabIndex={-1}
          className="text-sm text-[var(--sc-text-primary)]"
          data-testid="semantic-model-status"
        >
          {t(STATUS_KEY[status])}
        </p>
        {status === 'missing' && (
          <p className="mt-1 text-xs text-[var(--sc-text-muted)]">
            {t('settings.ai.localAi.semanticDownloadNotice', {
              size: formatNumber(EMBEDDING_MODEL_DOWNLOAD_MB),
              source: EMBEDDING_MODEL_SOURCE,
            })}
          </p>
        )}
        {download.failed && (
          <p className="mt-1 text-xs text-[var(--sc-warning-fg)]" role="status">
            {t('settings.ai.localAi.semanticDownloadFailed')}
          </p>
        )}
        <div ref={actionsRef} aria-busy={download.fraction !== null}>
          <SemanticModelActions status={status} download={download} disabled={disabled} />
        </div>
      </CardContent>
    </Card>
  );
};

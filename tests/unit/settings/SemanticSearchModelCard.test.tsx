// QNBS-v3 (#1402): the semantic search model card — the only UI that downloads the embedding model.
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  announce: vi.fn(),
  isDownloaded: vi.fn(),
  download: vi.fn(),
  dispatch: vi.fn(),
}));

vi.mock('../../../app/hooks', () => ({ useAppDispatch: () => mocks.dispatch }));

vi.mock('../../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, vars?: Record<string, string>) => (vars ? `${k} ${JSON.stringify(vars)}` : k),
    formatNumber: (n: number) => `#${n}`,
  }),
}));
vi.mock('../../../contexts/LiveRegionContext', () => ({
  useAnnounce: () => mocks.announce,
}));
vi.mock('../../../services/ai/localEmbeddingService', () => ({
  EMBEDDING_MODEL_DOWNLOAD_MB: 24,
  EMBEDDING_MODEL_SOURCE: 'huggingface.co',
  isEmbeddingModelDownloaded: () => mocks.isDownloaded(),
  downloadEmbeddingModel: (opts: unknown) => mocks.download(opts),
}));

import { semanticSearchModelReady } from '../../../app/localAiActions';
import { SemanticSearchModelCard } from '../../../components/settings/SemanticSearchModelCard';

const K = 'settings.ai.localAi.';

type DownloadOpts = { signal: AbortSignal; onProgress: (f: number) => void };

function deferredDownload() {
  let resolve: () => void = () => {};
  let opts: DownloadOpts | undefined;
  mocks.download.mockImplementation((o: DownloadOpts) => {
    opts = o;
    return new Promise<void>((res, rej) => {
      resolve = res;
      o.signal.addEventListener('abort', () => rej(new DOMException('Aborted', 'AbortError')));
    });
  });
  return { resolve: () => resolve(), opts: () => opts as DownloadOpts };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isDownloaded.mockResolvedValue(false);
});

describe('SemanticSearchModelCard', () => {
  it('names the size and source before any download and starts nothing on its own', async () => {
    render(<SemanticSearchModelCard />);
    expect(screen.getByTestId('semantic-model-status').textContent).toBe(
      `${K}semanticStatusChecking`,
    );
    expect(await screen.findByText(`${K}semanticStatusMissing`)).toBeTruthy();
    expect(
      screen.getByText(`${K}semanticDownloadNotice {"size":"#24","source":"huggingface.co"}`),
    ).toBeTruthy();
    expect(mocks.download).not.toHaveBeenCalled();
  });

  it('shows the ready state without a download button when the model is cached', async () => {
    mocks.isDownloaded.mockResolvedValue(true);
    render(<SemanticSearchModelCard />);
    expect(await screen.findByText(`${K}semanticStatusReady`)).toBeTruthy();
    expect(screen.queryByText(`${K}semanticDownloadButton`)).toBeNull();
  });

  it('downloads on click, shows progress, announces and re-checks the cache', async () => {
    const user = userEvent.setup();
    const onBusyChange = vi.fn();
    const pending = deferredDownload();
    render(<SemanticSearchModelCard onBusyChange={onBusyChange} />);
    await user.click(await screen.findByText(`${K}semanticDownloadButton`));

    expect(onBusyChange).toHaveBeenLastCalledWith(true);
    act(() => pending.opts().onProgress(0.42));
    const bar = screen.getByRole('progressbar');
    const region = bar.closest('[aria-busy]');
    expect(region?.getAttribute('aria-busy')).toBe('true');
    expect(bar.getAttribute('value')).toBe('42');
    expect(bar.getAttribute('aria-label')).toBe(`${K}semanticProgressLabel {"percent":"#42"}`);

    mocks.isDownloaded.mockResolvedValue(true);
    await act(async () => pending.resolve());

    expect(await screen.findByText(`${K}semanticStatusReady`)).toBeTruthy();
    expect(mocks.announce).toHaveBeenCalledWith(`${K}semanticReadyAnnounce`, 'polite');
    expect(onBusyChange).toHaveBeenLastCalledWith(false);
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(region?.getAttribute('aria-busy')).toBe('false');
    // QNBS-v3: the open project's index is rebuilt with vectors, and focus lands on the status, not the page.
    expect(mocks.dispatch).toHaveBeenCalledExactlyOnceWith(semanticSearchModelReady());
    expect(document.activeElement).toBe(screen.getByTestId('semantic-model-status'));
  });

  it('rebuilds and moves focus even when a newer storage estimate supersedes the post-download check', async () => {
    const user = userEvent.setup();
    const pending = deferredDownload();
    const checks: Array<(v: boolean) => void> = [];
    const estimate = { modelCacheCount: 1 };
    const { rerender } = render(<SemanticSearchModelCard storageEstimate={estimate} />);
    await waitFor(() => expect(mocks.isDownloaded).toHaveBeenCalledTimes(1));
    mocks.isDownloaded.mockImplementation(() => new Promise<boolean>((res) => checks.push(res)));
    await user.click(await screen.findByText(`${K}semanticDownloadButton`));
    await act(async () => pending.resolve());
    // QNBS-v3: the section's refreshed estimate starts a newer check before the post-download one resolves.
    rerender(<SemanticSearchModelCard storageEstimate={{ modelCacheCount: 2 }} />);
    expect(checks).toHaveLength(2);
    await act(async () => checks[0]?.(true));
    await act(async () => checks[1]?.(true));

    expect(await screen.findByText(`${K}semanticStatusReady`)).toBeTruthy();
    expect(mocks.dispatch).toHaveBeenCalledExactlyOnceWith(semanticSearchModelReady());
    expect(document.activeElement).toBe(screen.getByTestId('semantic-model-status'));
  });

  it('neither rebuilds nor moves focus when the cache check after a download still finds files missing', async () => {
    const user = userEvent.setup();
    mocks.download.mockResolvedValue(undefined);
    render(<SemanticSearchModelCard />);
    await user.click(await screen.findByText(`${K}semanticDownloadButton`));

    await waitFor(() => expect(mocks.isDownloaded).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(`${K}semanticStatusMissing`)).toBeTruthy();
    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(document.activeElement?.textContent).toBe(`${K}semanticDownloadButton`);
    // QNBS-v3: an unverified download is reported as failed, never announced as done.
    await waitFor(() =>
      expect(mocks.announce).toHaveBeenCalledWith(`${K}semanticDownloadFailed`, 'polite'),
    );
    expect(mocks.announce).not.toHaveBeenCalledWith(`${K}semanticReadyAnnounce`, 'polite');
    expect(screen.getByText(`${K}semanticDownloadFailed`)).toBeTruthy();
  });

  it('leaves focus where the user moved it while the post-download check ran', async () => {
    const user = userEvent.setup();
    const pending = deferredDownload();
    const checks: Array<(v: boolean) => void> = [];
    render(
      <>
        <button type="button">elsewhere</button>
        <SemanticSearchModelCard />
      </>,
    );
    await user.click(await screen.findByText(`${K}semanticDownloadButton`));
    mocks.isDownloaded.mockImplementation(() => new Promise<boolean>((res) => checks.push(res)));
    await act(async () => pending.resolve());
    screen.getByText('elsewhere').focus();
    await act(async () => checks[0]?.(true));

    expect(await screen.findByText(`${K}semanticStatusReady`)).toBeTruthy();
    expect(mocks.dispatch).toHaveBeenCalledExactlyOnceWith(semanticSearchModelReady());
    expect(document.activeElement?.textContent).toBe('elsewhere');
  });

  it('cancels a running download and announces the cancellation, not a failure', async () => {
    const user = userEvent.setup();
    const pending = deferredDownload();
    render(<SemanticSearchModelCard />);
    await user.click(await screen.findByText(`${K}semanticDownloadButton`));
    // QNBS-v3: the same button turns into Cancel, so keyboard focus is not dropped to the page.
    expect(document.activeElement?.textContent).toBe(`${K}semanticCancelButton`);
    await user.click(screen.getByText(`${K}semanticCancelButton`));

    expect(pending.opts().signal.aborted).toBe(true);
    await waitFor(() =>
      expect(mocks.announce).toHaveBeenCalledWith(`${K}semanticCancelledAnnounce`, 'polite'),
    );
    expect(screen.queryByText(`${K}semanticDownloadFailed`)).toBeNull();
    expect(await screen.findByText(`${K}semanticDownloadButton`)).toBeTruthy();
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it('rebuilds when a cancel comes after every file is already stored', async () => {
    const user = userEvent.setup();
    deferredDownload();
    render(<SemanticSearchModelCard />);
    await user.click(await screen.findByText(`${K}semanticDownloadButton`));
    mocks.isDownloaded.mockResolvedValue(true);
    await user.click(screen.getByText(`${K}semanticCancelButton`));

    expect(await screen.findByText(`${K}semanticStatusReady`)).toBeTruthy();
    expect(mocks.dispatch).toHaveBeenCalledExactlyOnceWith(semanticSearchModelReady());
    expect(document.activeElement).toBe(screen.getByTestId('semantic-model-status'));
    expect(mocks.announce).toHaveBeenCalledWith(`${K}semanticCancelledAnnounce`, 'polite');
    // QNBS-v3: the last announcement matches the verified cache, which is ready.
    await waitFor(() =>
      expect(mocks.announce).toHaveBeenLastCalledWith(`${K}semanticReadyAnnounce`, 'polite'),
    );
    expect(screen.queryByText(`${K}semanticDownloadFailed`)).toBeNull();
  });

  it('announces ready, not a failure, when the load fails after every file was stored', async () => {
    const user = userEvent.setup();
    mocks.download.mockRejectedValue(new Error('pipeline init failed'));
    // QNBS-v3: the initial check finds nothing; the check after the failed load finds every file.
    mocks.isDownloaded.mockResolvedValueOnce(false).mockResolvedValue(true);
    render(<SemanticSearchModelCard />);
    await user.click(await screen.findByText(`${K}semanticDownloadButton`));

    expect(await screen.findByText(`${K}semanticStatusReady`)).toBeTruthy();
    await waitFor(() =>
      expect(mocks.announce).toHaveBeenCalledWith(`${K}semanticReadyAnnounce`, 'polite'),
    );
    expect(mocks.announce).not.toHaveBeenCalledWith(`${K}semanticDownloadFailed`, 'polite');
    expect(screen.queryByText(`${K}semanticDownloadFailed`)).toBeNull();
    expect(mocks.dispatch).toHaveBeenCalledExactlyOnceWith(semanticSearchModelReady());
  });

  it('stays busy through the cache check, so a second download cannot start before the first is settled', async () => {
    const user = userEvent.setup();
    const onBusyChange = vi.fn();
    const pending = deferredDownload();
    const checks: Array<(v: boolean) => void> = [];
    render(<SemanticSearchModelCard onBusyChange={onBusyChange} />);
    await user.click(await screen.findByText(`${K}semanticDownloadButton`));
    mocks.isDownloaded.mockImplementation(() => new Promise<boolean>((res) => checks.push(res)));
    await act(async () => pending.resolve());

    expect(checks).toHaveLength(1);
    expect(screen.queryByText(`${K}semanticDownloadButton`)).toBeNull();
    expect(screen.getByText(`${K}semanticCancelButton`)).toBeTruthy();
    expect(onBusyChange).toHaveBeenLastCalledWith(true);
    await act(async () => checks[0]?.(false));

    expect(await screen.findByText(`${K}semanticDownloadButton`)).toBeTruthy();
    expect(onBusyChange).toHaveBeenLastCalledWith(false);
    expect(mocks.announce).toHaveBeenLastCalledWith(`${K}semanticDownloadFailed`, 'polite');
    expect(mocks.download).toHaveBeenCalledTimes(1);
  });

  it('reports a failed download and keeps keyword search', async () => {
    const user = userEvent.setup();
    mocks.download.mockRejectedValue(new Error('Forbidden'));
    render(<SemanticSearchModelCard />);
    await user.click(await screen.findByText(`${K}semanticDownloadButton`));

    expect(await screen.findByRole('status')).toBeTruthy();
    expect(screen.getByText(`${K}semanticDownloadFailed`)).toBeTruthy();
    expect(mocks.announce).toHaveBeenCalledWith(`${K}semanticDownloadFailed`, 'polite');
    expect(screen.getByText(`${K}semanticStatusMissing`)).toBeTruthy();
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it('cancels the download when the card unmounts', async () => {
    const user = userEvent.setup();
    const pending = deferredDownload();
    const { unmount } = render(<SemanticSearchModelCard />);
    await user.click(await screen.findByText(`${K}semanticDownloadButton`));
    unmount();
    expect(pending.opts().signal.aborted).toBe(true);
  });

  it('disables the download while the caller clears the model cache, and re-checks on refresh', async () => {
    const { rerender } = render(
      <SemanticSearchModelCard disabled storageEstimate={{ modelCacheCount: 1 }} />,
    );
    const button = (await screen.findByText(`${K}semanticDownloadButton`)).closest('button');
    expect(button?.hasAttribute('disabled')).toBe(true);
    expect(mocks.isDownloaded).toHaveBeenCalledTimes(1);

    mocks.isDownloaded.mockResolvedValue(true);
    rerender(<SemanticSearchModelCard storageEstimate={{ modelCacheCount: 2 }} />);
    expect(await screen.findByText(`${K}semanticStatusReady`)).toBeTruthy();
    expect(mocks.isDownloaded).toHaveBeenCalledTimes(2);
  });

  it('shows "not downloaded" without a cache lookup when no model cache bucket exists', async () => {
    mocks.isDownloaded.mockResolvedValue(true);
    render(<SemanticSearchModelCard storageEstimate={{ modelCacheCount: 0 }} />);
    expect(await screen.findByText(`${K}semanticStatusMissing`)).toBeTruthy();
    expect(mocks.isDownloaded).not.toHaveBeenCalled();
  });

  it('ignores an older cache check that resolves after a newer one', async () => {
    let resolveFirst: (v: boolean) => void = () => {};
    mocks.isDownloaded.mockImplementationOnce(
      () =>
        new Promise<boolean>((res) => {
          resolveFirst = res;
        }),
    );
    const { rerender } = render(
      <SemanticSearchModelCard storageEstimate={{ modelCacheCount: 1 }} />,
    );
    mocks.isDownloaded.mockResolvedValue(true);
    rerender(<SemanticSearchModelCard storageEstimate={{ modelCacheCount: 2 }} />);
    expect(await screen.findByText(`${K}semanticStatusReady`)).toBeTruthy();
    await act(async () => resolveFirst(false));
    expect(screen.getByText(`${K}semanticStatusReady`)).toBeTruthy();
  });
});

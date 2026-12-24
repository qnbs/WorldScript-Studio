import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackupStatus } from '../../components/dashboard/BackupStatus';
import {
  BACKUP_INTERVAL_MS,
  noteProjectEdited,
  noteProjectExported,
} from '../../services/backupReminder';
import type { StorageProtection } from '../../services/persistentStorage';

const h = vi.hoisted(() => ({
  get: vi.fn<() => Promise<StorageProtection>>(),
  request: vi.fn<() => Promise<StorageProtection>>(),
  announce: vi.fn(),
  quietAnswer: (_protection: StorageProtection): void => undefined,
}));
vi.mock('../../services/persistentStorage', () => ({
  getStorageProtection: h.get,
  requestStorageProtection: h.request,
  subscribeStorageProtection: (listener: typeof h.quietAnswer) => {
    h.quietAnswer = listener;
    return () => undefined;
  },
}));
vi.mock('../../contexts/LiveRegionContext', () => ({ useAnnounce: () => h.announce }));
vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key.replace('dashboard.backup.', '') }),
}));

const show = async () => {
  render(<BackupStatus projectId="p" />);
  await act(async () => {});
};

describe('BackupStatus', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
    h.announce.mockClear();
    h.get.mockReset().mockResolvedValue('unsupported');
    h.request.mockReset();
  });

  afterEach(() => vi.restoreAllMocks());

  it('shows the reminder until the project is exported', async () => {
    noteProjectEdited('p', Date.now() - BACKUP_INTERVAL_MS);
    await show();
    expect(screen.getByText('neverExported')).toBeInTheDocument();
    expect(screen.getByText('overdue')).toBeInTheDocument();
    act(() => noteProjectExported('p'));
    expect(screen.getByText('lastExport')).toBeInTheDocument();
    expect(screen.queryByText('overdue')).toBeNull();
  });

  it('says nothing about storage where the browser cannot answer', async () => {
    await show();
    expect(screen.queryByText(/storage/)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each([
    ['protected', 'storageProtected', false],
    ['atRisk', 'storageRefused', true],
    ['unsupported', 'storageRefused', true],
  ] as const)('answers the click when the browser says %s', async (answer, text, stays) => {
    h.get.mockResolvedValue('atRisk');
    h.request.mockResolvedValue(answer);
    await show();
    expect(screen.getByText('storageAtRisk')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'protectStorage' }));
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(h.announce).toHaveBeenCalledWith(text);
    expect(screen.queryByRole('button') !== null).toBe(stays);
  });

  it('shows the answer to the quiet request while the card is open', async () => {
    h.get.mockResolvedValue('atRisk');
    await show();
    act(() => h.quietAnswer('protected'));
    expect(screen.getByText('storageProtected')).toBeInTheDocument();
  });

  it('is busy while the browser asks and does not ask twice', async () => {
    h.get.mockResolvedValue('atRisk');
    let answer: (protection: StorageProtection) => void = () => undefined;
    h.request.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await show();
    const button = screen.getByRole('button');
    await userEvent.click(button);
    await userEvent.click(button);
    expect(button.parentElement).toHaveAttribute('aria-busy', 'true');
    expect(h.request).toHaveBeenCalledTimes(1);
    await act(async () => answer('protected'));
    expect(screen.queryByRole('button')).toBeNull();
  });
});

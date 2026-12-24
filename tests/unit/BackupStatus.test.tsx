import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
}));
vi.mock('../../services/persistentStorage', () => ({
  getStorageProtection: h.get,
  requestStorageProtection: h.request,
}));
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
    h.get.mockReset().mockResolvedValue('unsupported');
    h.request.mockReset();
  });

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
    expect(screen.queryByRole('status')).toBeNull();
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
    expect(screen.queryByRole('button') !== null).toBe(stays);
  });
});

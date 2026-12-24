import { beforeEach, describe, expect, it, vi } from 'vitest';
import { remindOfBackup } from '../../app/backupReminderNotice';
import {
  BACKUP_INTERVAL_MS,
  BACKUP_LOG_KEY,
  getBackupStatus,
  noteProjectEdited,
  noteProjectExported,
  subscribeBackupLog,
  takeBackupReminder,
} from '../../services/backupReminder';

vi.mock('../../services/i18n/staticTranslate', () => ({
  getCurrentLanguage: () => 'en',
  getStaticTranslation: async (key: string) => key,
}));

const DAY = 24 * 60 * 60 * 1000;
const START = 1_800_000_000_000;

describe('backup reminder', () => {
  beforeEach(() => localStorage.clear());

  it('says nothing about a project that was never edited', () => {
    expect(getBackupStatus('p', START)).toEqual({ exportedAt: null, overdue: false });
    expect(takeBackupReminder('p', START)).toBe(false);
  });

  it('is overdue two weeks after the first edit that no export contains', () => {
    noteProjectEdited('p', START);
    noteProjectEdited('p', START + 10 * DAY);
    expect(getBackupStatus('p', START + BACKUP_INTERVAL_MS - 1).overdue).toBe(false);
    expect(getBackupStatus('p', START + BACKUP_INTERVAL_MS).overdue).toBe(true);
    expect(getBackupStatus('other', START + BACKUP_INTERVAL_MS).overdue).toBe(false);
  });

  it('starts again after an export and stays quiet without new edits', () => {
    noteProjectEdited('p', START);
    noteProjectExported('p', START + 20 * DAY, START + 20 * DAY);
    expect(getBackupStatus('p', START + 400 * DAY)).toEqual({
      exportedAt: START + 20 * DAY,
      overdue: false,
    });
    noteProjectEdited('p', START + 30 * DAY);
    expect(getBackupStatus('p', START + 44 * DAY).overdue).toBe(true);
  });

  it('still counts an edit that was stored while the export was being made', () => {
    noteProjectEdited('p', START);
    const readAt = START + 5 * DAY;
    noteProjectEdited('p', readAt + 1);
    noteProjectExported('p', readAt, readAt + 2);
    expect(getBackupStatus('p', readAt + BACKUP_INTERVAL_MS)).toEqual({
      exportedAt: readAt + 2,
      overdue: false,
    });
    expect(getBackupStatus('p', readAt + 1 + BACKUP_INTERVAL_MS).overdue).toBe(true);
  });

  it('reminds at most once every two weeks', () => {
    noteProjectEdited('p', START);
    const due = START + BACKUP_INTERVAL_MS;
    expect(takeBackupReminder('p', due)).toBe(true);
    expect(takeBackupReminder('p', due + 13 * DAY)).toBe(false);
    expect(takeBackupReminder('p', due + 14 * DAY)).toBe(true);
  });

  it.each(['not json', '[]', 'null', '{"p":7}', '{"p":{"editedSince":"soon"}}'])(
    'survives a damaged log: %s',
    (stored) => {
      localStorage.setItem(BACKUP_LOG_KEY, stored);
      expect(getBackupStatus('p', START)).toEqual({ exportedAt: null, overdue: false });
      noteProjectExported('p', START, START);
      expect(getBackupStatus('p', START).exportedAt).toBe(START);
    },
  );

  it('does not remind at every start when the browser stores nothing', () => {
    noteProjectEdited('p', START);
    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(() => noteProjectExported('q', START)).not.toThrow();
    expect(takeBackupReminder('p', START + BACKUP_INTERVAL_MS)).toBe(false);
    setItem.mockRestore();
  });

  it('tells the page about a new export', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeBackupLog(listener);
    noteProjectExported('p', START);
    unsubscribe();
    noteProjectExported('p', START + 1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('shows one message at the start when a backup is overdue', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(START);
    const dispatch = vi.fn();
    const store = {
      getState: () => ({ project: { present: { data: { id: 'p' } } } }),
      dispatch,
    } as unknown as Parameters<typeof remindOfBackup>[0];
    await remindOfBackup(store);
    expect(dispatch).not.toHaveBeenCalled();

    noteProjectEdited('p', START - BACKUP_INTERVAL_MS);
    await remindOfBackup(store);
    await remindOfBackup(store);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0]?.[0].payload).toMatchObject({
      type: 'info',
      description: 'dashboard.backup.overdue',
    });
    clock.mockRestore();
  });
});

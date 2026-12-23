import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  status: 'idle' as string,
  listeners: new Set<() => void>(),
  retry: vi.fn(),
  text: vi.fn(),
  project: vi.fn(),
}));
vi.mock('../../app/updateReload', () => ({
  getUpdateReloadStatus: () => h.status,
  subscribeUpdateReload: (listener: () => void) => {
    h.listeners.add(listener);
    return () => h.listeners.delete(listener);
  },
  retryUpdateReload: h.retry,
}));
vi.mock('../../services/unsavedCopy', () => ({
  downloadManuscriptText: h.text,
  downloadProjectCopy: h.project,
}));
vi.mock('../../components/ui/PWAComponents', () => ({ PWAUpdateToast: () => <p>update toast</p> }));
vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import { appStoreRef } from '../../app/storeRef';
import { UnstoredEditsNotice } from '../../components/ui/UnstoredEditsNotice';
import { UpdateNotices } from '../../components/ui/UpdateNotices';
import { noteLoadedProject, noteOutdatedProject } from '../../services/browserProjectBaseline';

const setStatus = (status: string) =>
  act(() => {
    h.status = status;
    for (const listener of h.listeners) listener();
  });
const button = (key: string) => screen.getByRole('button', { name: `pwa.unstored.${key}` });
const state = { project: 'state' };

beforeEach(() => {
  vi.clearAllMocks();
  h.status = 'idle';
  h.listeners.clear();
  noteLoadedProject(null);
  h.text.mockReset();
  appStoreRef.current = { getState: () => state as never, dispatch: vi.fn() as never };
});

describe('UnstoredEditsNotice', () => {
  it('appears only while an update waits for unstored edits', () => {
    const { container } = render(<UnstoredEditsNotice />);
    expect(container.firstChild).toBeNull();
    setStatus('blocked');
    expect(screen.getByRole('alert').textContent).toContain('pwa.unstored.title');
  });

  it('says so when saving again fails', async () => {
    h.status = 'blocked';
    render(<UnstoredEditsNotice />);
    await act(async () => fireEvent.click(button('saveAgain')));
    expect(h.retry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status').textContent).toBe('pwa.unstored.stillFailing');
  });

  it('keeps the focus but starts no second save while one is running', () => {
    h.status = 'saving';
    render(<UnstoredEditsNotice />);
    const saving = button('saving');
    expect(saving.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByTestId('unstored-edits-notice').getAttribute('aria-busy')).toBe('true');
    saving.focus();
    expect(document.activeElement).toBe(saving);
    fireEvent.click(saving);
    expect(h.retry).not.toHaveBeenCalled();
  });

  it('offers the text and the whole project from the current state', () => {
    h.status = 'blocked';
    render(<UnstoredEditsNotice />);
    fireEvent.click(button('downloadText'));
    fireEvent.click(button('downloadProject'));
    expect(h.text).toHaveBeenCalledWith(state);
    expect(h.project).toHaveBeenCalledWith(state);
  });

  it('reports a copy that could not be created', () => {
    h.status = 'blocked';
    h.text.mockImplementation(() => {
      throw new Error('refused');
    });
    render(<UnstoredEditsNotice />);
    fireEvent.click(button('downloadText'));
    expect(screen.getByRole('status').textContent).toBe('pwa.unstored.copyFailed');
  });
});

describe('UpdateNotices', () => {
  it('replaces the normal update message while edits are not stored', () => {
    render(<UpdateNotices />);
    expect(screen.getByText('update toast')).toBeTruthy();
    setStatus('blocked');
    expect(screen.queryByText('update toast')).toBeNull();
    expect(screen.getByTestId('unstored-edits-notice')).toBeTruthy();
  });

  it('puts a newer project from another tab first and still offers the copies (#480)', () => {
    h.status = 'blocked';
    render(<UpdateNotices />);
    act(() => noteOutdatedProject());
    expect(screen.queryByTestId('unstored-edits-notice')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('desktop.staleWriter.title');
    expect(screen.getByRole('button', { name: 'error.startup.reload' })).toBeTruthy();
    fireEvent.click(button('downloadText'));
    expect(h.text).toHaveBeenCalledWith(state);
  });
});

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
vi.mock('../../components/ui/PWAComponents', () => ({
  PWAUpdateToast: () => <button type="button">update toast</button>,
}));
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

  it('reports a copy that could not be created', async () => {
    h.status = 'blocked';
    h.text.mockImplementation(() => {
      throw new Error('refused');
    });
    render(<UnstoredEditsNotice />);
    fireEvent.click(button('downloadText'));
    expect(screen.getByRole('status').textContent).toBe('pwa.unstored.copyFailed');
    // The answer to a later attempt replaces it, and a copy that works clears it.
    await act(async () => fireEvent.click(button('saveAgain')));
    expect(screen.getByRole('status').textContent).toBe('pwa.unstored.stillFailing');
    fireEvent.click(button('downloadProject'));
    expect(screen.getByRole('status').textContent).toBe('');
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

  it.each([true, false])(
    'keeps the keyboard focus when one message replaces the other, but never takes it: %s',
    (inside) => {
      h.status = 'saving';
      render(<UpdateNotices />);
      if (inside) button('saving').focus();
      setStatus('otherTab');
      expect(document.activeElement).toBe(
        inside ? screen.getByText('update toast') : document.body,
      );
      setStatus('blocked');
      expect(document.activeElement).toBe(inside ? button('saveAgain') : document.body);
    },
  );

  it('puts a newer project from another tab first and still offers the copies (#480)', () => {
    h.status = 'blocked';
    render(<UpdateNotices />);
    act(() => noteOutdatedProject());
    expect(screen.queryByTestId('unstored-edits-notice')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('desktop.staleWriter.title');
    // The reload gives up the edits, so it comes after the copies.
    expect(screen.getAllByRole('button').map((element) => element.textContent)).toEqual([
      'pwa.unstored.downloadText',
      'pwa.unstored.downloadProject',
      'error.startup.reload',
    ]);
    fireEvent.click(button('downloadText'));
    expect(h.text).toHaveBeenCalledWith(state);
  });

  it.each([true, false])(
    'moves the keyboard focus along only if the replaced notice had it: %s',
    (inside) => {
      h.status = 'blocked';
      render(<UpdateNotices />);
      if (inside) button('saveAgain').focus();
      act(() => noteOutdatedProject());
      expect(document.activeElement).toBe(
        inside ? screen.getByTestId('outdated-project-notice') : document.body,
      );
    },
  );

  it('moves the keyboard focus from the normal update message as well', () => {
    render(<UpdateNotices />);
    screen.getByText('update toast').focus();
    act(() => noteOutdatedProject());
    expect(document.activeElement).toBe(screen.getByTestId('outdated-project-notice'));
  });
});

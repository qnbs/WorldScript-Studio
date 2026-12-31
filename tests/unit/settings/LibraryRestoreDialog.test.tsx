import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LibraryRestoreDialog } from '../../../components/settings/LibraryRestoreDialog';
import {
  decryptLibraryZipBlob,
  LibraryBackupError,
  type LibraryBackupErrorReason,
} from '../../../services/libraryBackupService';
import {
  listRestorableProjects,
  OpenProjectNotKeptError,
  restoreLibraryProject,
} from '../../../services/libraryRestore';

const KEY = 'settings.data.libraryRestore';

const { dispatch, state } = vi.hoisted(() => ({
  dispatch: vi.fn(),
  state: { project: { present: { data: null as unknown } } },
}));

vi.mock('../../../app/hooks', () => ({
  useAppDispatch: () => dispatch,
  useAppSelector: (selector: (s: unknown) => unknown) => selector(state),
}));
vi.mock('../../../features/project/thunks/projectManagementThunks', () => ({
  importProjectThunk: vi.fn(),
}));
vi.mock('../../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, language: 'en' }),
}));
vi.mock('../../../services/libraryBackupService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/libraryBackupService')>()),
  decryptLibraryZipBlob: vi.fn(),
}));
vi.mock('../../../services/libraryRestore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/libraryRestore')>()),
  listRestorableProjects: vi.fn(),
  restoreLibraryProject: vi.fn(),
}));

const entry = {
  index: 0,
  title: 'Damaged',
  chapters: 0,
  words: 0,
  versions: 0,
  researchFiles: 0,
  pictures: 0,
  missingPictures: 0,
  readable: false,
};
const readable = {
  ...entry,
  index: 1,
  title: 'The Lighthouse',
  missingPictures: 2,
  readable: true,
};

const button = (name: string) => screen.getByRole('button', { name: `${KEY}.${name}` });

const onRestored = vi.fn();

async function openBackup(): Promise<void> {
  render(<LibraryRestoreDialog onRestored={onRestored} />);
  fireEvent.change(screen.getByLabelText(`${KEY}.button`, { selector: 'input' }), {
    target: { files: [new File(['zip'], 'backup.zip')] },
  });
  fireEvent.change(screen.getByLabelText('settings.data.libraryExport.passphraseLabel'), {
    target: { value: ' secret ' },
  });
  fireEvent.click(button('open'));
}

describe('LibraryRestoreDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.project.present.data = { id: 'open', title: 'Open', manuscript: [{ content: 'Text' }] };
    vi.mocked(decryptLibraryZipBlob).mockResolvedValue({} as never);
    vi.mocked(listRestorableProjects).mockReturnValue([entry, readable]);
    vi.mocked(restoreLibraryProject).mockResolvedValue({ skipped: 0 });
  });

  it('opens the backup, preselects the first readable project and restores it', async () => {
    await openBackup();
    const [damaged, good] = await screen.findAllByRole('radio');
    // The export trims the passphrase, so the restore has to as well.
    expect(decryptLibraryZipBlob).toHaveBeenCalledWith(expect.any(File), 'secret');
    expect(damaged).toBeDisabled();
    expect(good).toBeChecked();
    expect(screen.getByText(`${KEY}.missingPictures`)).toBeInTheDocument();
    expect(screen.getByText(`${KEY}.replaceHint`)).toBeInTheDocument();

    fireEvent.click(button('restore'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(vi.mocked(restoreLibraryProject).mock.calls[0]?.[0]).toMatchObject({
      index: 1,
      keepOpen: { project: { id: 'open' }, label: `${KEY}.keptVersionName` },
    });
    expect(dispatch.mock.calls[0]?.[0].payload).toMatchObject({
      type: 'success',
      description: `${KEY}.successBody`,
    });
    expect(onRestored).toHaveBeenCalledTimes(1);
  });

  it('reports parts that could not be restored', async () => {
    vi.mocked(restoreLibraryProject).mockResolvedValue({ skipped: 3 });
    await openBackup();
    fireEvent.click(await screen.findByRole('button', { name: `${KEY}.restore` }));
    await waitFor(() => expect(dispatch).toHaveBeenCalled());
    expect(dispatch.mock.calls[0]?.[0].payload).toMatchObject({
      type: 'info',
      description: `${KEY}.partlyBody`,
    });
  });

  it.each<[LibraryBackupErrorReason, string]>([
    ['wrong-password', 'errorPassword'],
    ['newer-version', 'errorNewerVersion'],
    ['not-a-backup', 'errorNotABackup'],
  ])('explains %s and stays open for another try', async (reason, key) => {
    vi.mocked(decryptLibraryZipBlob).mockRejectedValue(new LibraryBackupError(reason));
    await openBackup();
    expect(await screen.findByRole('alert')).toHaveTextContent(`${KEY}.${key}`);
    expect(button('open')).toBeEnabled();
  });

  it('asks before replacing an open project that could not be kept', async () => {
    vi.mocked(restoreLibraryProject).mockRejectedValueOnce(
      new OpenProjectNotKeptError({ cause: new Error('refused') }),
    );
    await openBackup();
    fireEvent.click(await screen.findByRole('button', { name: `${KEY}.restore` }));
    expect(await screen.findByRole('alert')).toHaveTextContent(`${KEY}.errorNotKept`);
    expect(dispatch).not.toHaveBeenCalled();
    // The promise to keep the open text must go once it cannot be held.
    expect(screen.queryByText(`${KEY}.replaceHint`)).toBeNull();

    fireEvent.click(button('restoreAnyway'));
    await waitFor(() => expect(dispatch).toHaveBeenCalled());
    expect(vi.mocked(restoreLibraryProject).mock.calls[1]?.[0].keepOpen).toBeNull();
  });

  it('says that the open project is unchanged when restoring fails', async () => {
    vi.mocked(restoreLibraryProject).mockRejectedValue(new Error('disk full'));
    await openBackup();
    fireEvent.click(await screen.findByRole('button', { name: `${KEY}.restore` }));
    expect(await screen.findByRole('alert')).toHaveTextContent(`${KEY}.errorRestore`);
    expect(onRestored).not.toHaveBeenCalled();
  });

  it('keeps an open project that has an outline but no text yet', async () => {
    const outline = [{ id: 'o1', title: 'Storm' }];
    state.project.present.data = { id: 'open', title: '', manuscript: [], outline };
    await openBackup();
    fireEvent.click(await screen.findByRole('button', { name: `${KEY}.restore` }));
    await waitFor(() => expect(restoreLibraryProject).toHaveBeenCalled());
    expect(vi.mocked(restoreLibraryProject).mock.calls[0]?.[0].keepOpen).toMatchObject({
      project: { outline },
    });
  });

  it('does not talk about replacing when nobody has worked in the open project, also after a language change', async () => {
    state.project.present.data = {
      id: 'open',
      title: 'Meine unbenannte Geschichte',
      logline: 'Eine Reise von tausend Meilen beginnt mit einem einzigen Schritt...',
      manuscript: [{ id: 's1', title: 'Kapitel 1', content: '' }],
    };
    await openBackup();
    await screen.findAllByRole('radio');
    expect(screen.queryByText(`${KEY}.replaceHint`)).toBeNull();
  });
});

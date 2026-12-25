import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StartOptions } from '../../../components/manuscript/StartOptions';
import { projectActions } from '../../../features/project/projectSlice';

const dispatch = vi.fn();
const onNavigate = vi.fn();
let manuscript: { id: string; title: string; content: string }[] = [];
vi.mock('../../../contexts/ManuscriptViewContext', () => ({
  useManuscriptViewContext: () => ({
    t: (key: string) => key,
    project: { id: 'p1', manuscript },
    dispatch,
    onNavigate,
    editorRef: { current: null },
  }),
}));
vi.mock('../../../app/hooks', () => ({
  useAppSelector: (select: (state: unknown) => unknown) => select({ settings: {} }),
}));
// Outside the browser mammoth takes a buffer; the app passes what the browser version takes.
vi.mock('mammoth', async (original) => {
  const { default: mammoth } = await original<{ default: typeof import('mammoth') }>();
  return {
    convertToHtml: ({ arrayBuffer }: { arrayBuffer: ArrayBuffer }) =>
      mammoth.convertToHtml({ buffer: Buffer.from(arrayBuffer) }),
  };
});
vi.mock('../../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, language: 'en' }),
}));

const openDialog = () => fireEvent.click(screen.getByRole('button', { name: /start\.bringText/ }));
const paste = (text: string) => {
  fireEvent.change(screen.getByLabelText('manuscript.start.paste'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'manuscript.start.takeOver' }));
};

describe('StartOptions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    manuscript = [{ id: 's1', title: 'Kapitel 1', content: '' }];
  });

  it.each([
    ['text is there', [{ id: 's1', title: '', content: 'Ein Satz' }]],
    [
      'there are more chapters',
      [
        { id: 's1', title: '', content: '' },
        { id: 's2', title: '', content: '' },
      ],
    ],
  ])('is gone once %s, so it can never replace anything', (_name, sections) => {
    manuscript = sections;
    render(<StartOptions />);
    expect(screen.queryByTestId('start-options')).toBeNull();
  });

  it('leads to the templates', () => {
    render(<StartOptions />);
    fireEvent.click(screen.getByRole('button', { name: /start\.template/ }));
    expect(onNavigate).toHaveBeenCalledWith('templates');
  });

  it('turns pasted text into chapters and keeps the first one in its place', () => {
    render(<StartOptions />);
    openDialog();
    paste('Vorwort\n# Flut\nText');
    const action = dispatch.mock.calls[0]?.[0];
    expect(action.type).toBe(projectActions.setManuscript.type);
    expect(action.payload).toEqual([
      { id: 's1', title: 'Kapitel 1', content: 'Vorwort' },
      { id: expect.any(String), title: 'Flut', content: 'Text' },
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says so when there is nothing to take over', () => {
    render(<StartOptions />);
    openDialog();
    paste('   ');
    expect(screen.getByRole('alert')).toHaveTextContent('manuscript.start.nothingFound');
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('asks for a file, and changes nothing when none is chosen', () => {
    render(<StartOptions />);
    openDialog();
    const input = screen.getByTestId('bring-text-file');
    const ask = vi.spyOn(input, 'click');
    fireEvent.click(screen.getByRole('button', { name: 'manuscript.start.chooseFile' }));
    expect(ask).toHaveBeenCalledOnce();
    fireEvent.change(input, { target: { files: [] } });
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('closes with Escape and leaves the project as it is', () => {
    render(<StartOptions />);
    openDialog();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('says so when a file cannot be read, and changes nothing', async () => {
    render(<StartOptions />);
    openDialog();
    const broken = new File(['not a zip'], 'kaputt.docx');
    fireEvent.change(screen.getByTestId('bring-text-file'), { target: { files: [broken] } });
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('manuscript.start.unreadable'),
    );
    expect(dispatch).not.toHaveBeenCalled();
  });
});

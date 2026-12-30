import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type AppDispatch, type RootState, setupStore } from '../../app/store';
import { useTransientUiStore } from '../../app/transientUiStore';
import { ManuscriptView } from '../../components/ManuscriptView';
import { ToastProvider } from '../../components/ui/Toast';
import { getProjectTargetIdentity } from '../../features/project/projectIdentity';
import { projectActions } from '../../features/project/projectSlice';
import { importProjectThunk } from '../../features/project/thunks/projectManagementThunks';
import { useManuscriptView } from '../../hooks/useManuscriptView';
import type { StorySection } from '../../types';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, language: 'en', dir: 'ltr' }),
}));

function setupEditor() {
  const store = setupStore();
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <Provider store={store}>
      <ToastProvider>{children}</ToastProvider>
    </Provider>
  );
  return { store, wrapper };
}

function makeSection(overrides: Partial<StorySection> = {}): StorySection {
  return {
    id: 'sec-1',
    title: 'At the North Gate',
    content: 'The wind rattled the iron bars.',
    act: 1,
    status: 'draft',
    ...overrides,
  };
}

function getState(store: ReturnType<typeof setupStore>): RootState {
  return store.getState() as RootState;
}

describe('Manuscript selection', () => {
  afterEach(() => {
    useTransientUiStore.getState().setPendingManuscriptTarget(null);
    useTransientUiStore.getState().setActiveSectionId(null);
  });
  it('focuses the requested chapter inside main on the first mount and ignores a stale jump', async () => {
    const user = userEvent.setup();
    const { store, wrapper } = setupEditor();
    store.dispatch(
      projectActions.setManuscript([
        makeSection({ id: 'sec-1', title: 'Chapter 1', content: '' }),
        makeSection({ id: 'sec-2', title: 'Chapter 2', content: '' }),
      ]),
    );
    const liveIdentity = getProjectTargetIdentity(getState(store).project.present);

    useTransientUiStore
      .getState()
      .setPendingManuscriptTarget({ sectionId: 'sec-2', projectIdentity: liveIdentity });
    const before = getState(store).project;
    const { unmount } = render(
      <main tabIndex={-1}>
        <ManuscriptView onNavigate={vi.fn()} />
      </main>,
      { wrapper },
    );
    const editor = screen.getByTestId('manuscript-editor-textarea');
    expect(editor).toHaveFocus();
    expect(screen.getByRole('main')).toContainElement(editor);
    expect(useTransientUiStore.getState().activeSectionId).toBe('sec-2');
    expect(useTransientUiStore.getState().pendingManuscriptTarget).toBeNull();
    expect(getState(store).project).toBe(before);
    await user.keyboard('A');
    expect(getState(store).project.present.data.manuscript.map((s) => s.content)).toEqual([
      '',
      'A',
    ]);
    unmount();

    useTransientUiStore
      .getState()
      .setPendingManuscriptTarget({ sectionId: 'sec-2', projectIdentity: 'id:other:gen:99' });
    render(
      <main tabIndex={-1}>
        <ManuscriptView onNavigate={vi.fn()} />
      </main>,
      { wrapper },
    );
    expect(screen.getByTestId('manuscript-editor-textarea')).not.toHaveFocus();
    expect(useTransientUiStore.getState().activeSectionId).toBe('sec-1');
    expect(useTransientUiStore.getState().pendingManuscriptTarget).toBeNull();
  });

  it('keeps the previous chapter on a rejected jump and refuses late input after the selection changes', () => {
    const { store, wrapper } = setupEditor();
    const a = makeSection({ id: 'a' });
    const b = makeSection({ id: 'b' });
    const c = makeSection({ id: 'c' });
    store.dispatch(projectActions.setManuscript([a, b, c]));

    const open = () => renderHook(() => useManuscriptView({ onNavigate: vi.fn() }), { wrapper });
    const first = open();
    act(() => first.result.current.setActiveSectionId(c.id));
    first.unmount();
    const projectIdentity = getProjectTargetIdentity(getState(store).project.present);
    useTransientUiStore.getState().setPendingManuscriptTarget({ sectionId: b.id, projectIdentity });
    store.dispatch(projectActions.setManuscript([a, c]));
    const { result } = open();
    expect(result.current.activeSection).toBe(c);
    expect(useTransientUiStore.getState().pendingManuscriptTarget).toBeNull();
    const stale = result.current;
    act(() => {
      store.dispatch(projectActions.setManuscript([c, { ...c }, a]));
      stale.handleContentChange(c.id, 'late');
      stale.handleTitleChange(c.id, 'late');
    });
    expect(getState(store).project.present.data.manuscript).toEqual([c, { ...c }, a]);
    expect(result.current.activeSection).toBe(a);
    act(() => {
      result.current.setActiveSectionId(c.id);
      result.current.handleDeleteSection(c.id);
    });
    expect(getState(store).project.present.data.manuscript).toHaveLength(3);
    expect(result.current.activeSection).toBe(a);
  });

  it('skips blank IDs and compares nonblank IDs verbatim', () => {
    const safe = makeSection({ id: ' x ' });
    const { store, wrapper } = setupEditor();
    store.dispatch(
      projectActions.setManuscript([
        makeSection({ id: ' ' }),
        makeSection({ id: '' }),
        safe,
        makeSection({ id: 'x' }),
      ]),
    );

    const { result } = renderHook(() => useManuscriptView({ onNavigate: vi.fn() }), { wrapper });
    expect(result.current.activeSection).toBe(safe);
  });

  it('preserves imported duplicate chapters without publishing or editing either copy', async () => {
    const { store, wrapper } = setupEditor();
    const b = makeSection({ id: 'b', content: 'B' });
    const manuscript = [b, { ...b, content: 'Copy' }];
    const file = new File([JSON.stringify({ title: 'T', logline: '', manuscript })], 'test.json', {
      type: 'application/json',
    });
    const dispatch = store.dispatch as AppDispatch;
    await dispatch(importProjectThunk(file)).unwrap();
    const before = getState(store).project;
    expect(before.present.data.manuscript).toEqual(manuscript);
    const onNavigate = vi.fn();
    const view = render(<ManuscriptView onNavigate={onNavigate} />, { wrapper });
    expect(screen.getByRole('heading', { name: 'manuscript.unaddressable.title' })).toBeVisible();
    expect(screen.getByText('manuscript.unaddressable.description')).toBeVisible();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByText('manuscript.addSection')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'sidebar.dashboard' }));
    expect(onNavigate).toHaveBeenCalledWith('dashboard');
    view.unmount();

    const { result } = renderHook(() => useManuscriptView({ onNavigate: vi.fn() }), { wrapper });
    expect(result.current.activeSection).toBeUndefined();
    expect(useTransientUiStore.getState().activeSectionId).toBeNull();
    act(() => result.current.handleContentChange(b.id, 'bad'));
    expect(getState(store).project).toBe(before);
    act(() => store.dispatch(projectActions.setManuscript([])));
    expect(result.current.activeSection).toBeUndefined();
    expect(result.current.activeSectionId).toBeNull();
  });

  it('refuses input from a previous project incarnation even when the chapter ID is reused', () => {
    const { store, wrapper } = setupEditor();
    const section = makeSection();
    store.dispatch(projectActions.setManuscript([section]));

    const { result } = renderHook(() => useManuscriptView({ onNavigate: vi.fn() }), { wrapper });
    const previous = result.current;
    const data = getState(store).project.present.data;
    const file = new File(['{}'], 'project.json');
    act(() => {
      store.dispatch(
        importProjectThunk.fulfilled(data, 'other', file, { replacementCarrier: null }),
      );
      previous.handleContentChange(section.id, 'late');
    });
    expect(getState(store).project.present.data.manuscript).toEqual([section]);
  });
});

import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { Provider } from 'react-redux';
import { describe, expect, it } from 'vitest';
import { type RootState, setupStore } from '../../../app/store';
import { importProjectThunk, projectActions } from '../../../features/project/projectSlice';
import { useObjectsView } from '../../../hooks/useObjectsView';

/** An open form belongs to the project it was opened in; a restored backup can have the same ids. */

const written = {
  name: 'Lantern',
  description: '',
  type: 'prop' as const,
  significance: '',
  notes: '',
  color: '#336699',
};
type View = ReturnType<typeof useObjectsView>;

function openedView() {
  const store = setupStore();
  const now = '2026-12-31T00:00:00.000Z';
  const base = { id: 'x-1', description: '', createdAt: now, updatedAt: now };
  store.dispatch(
    projectActions.addStoryObject({ ...base, ...written, name: 'Sword', groupIds: [] }),
  );
  store.dispatch(
    projectActions.addObjectGroup({ ...base, name: 'Weapons', color: '#ff0000', objectIds: [] }),
  );
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );
  const { result } = renderHook(() => useObjectsView(), { wrapper });
  const project = () => (store.getState() as RootState).project.present.data;
  const replaceProject = () => {
    const other = importProjectThunk.fulfilled({ ...project() }, 'r1', new File([], 'other.json'), {
      replacementCarrier: null,
    });
    act(() => void store.dispatch(other));
  };
  return { result, project, replaceProject };
}

describe('a form in the objects view while the project is replaced (#1199)', () => {
  it.each<[string, (view: View) => void, (view: View) => void]>([
    ['a new object', (v) => v.handleAddObject(), (v) => v.handleSaveObject(written)],
    [
      'an object',
      (v) => v.objects[0] && v.handleEditObject(v.objects[0]),
      (v) => v.handleSaveObject(written),
    ],
    ['a new group', (v) => v.handleAddGroup(), (v) => v.handleSaveGroup(written)],
    [
      'a group',
      (v) => v.groups[0] && v.handleEditGroup(v.groups[0]),
      (v) => v.handleSaveGroup(written),
    ],
  ])('%s: closes and writes nothing into the new project', (_what, open, save) => {
    const { result, project, replaceProject } = openedView();
    act(() => open(result.current));
    expect(result.current.isObjectFormOpen || result.current.isGroupFormOpen).toBe(true);
    const closing = result.current;
    replaceProject();
    const { storyObjects, objectGroups } = project();
    expect(result.current.isObjectFormOpen || result.current.isGroupFormOpen).toBe(false);
    act(() => save(closing));
    expect(project().storyObjects).toBe(storyObjects);
    expect(project().objectGroups).toBe(objectGroups);
  });

  it('still saves into the project it belongs to', () => {
    const { result, project } = openedView();
    act(
      () => result.current.objects[0] && result.current.handleEditObject(result.current.objects[0]),
    );
    act(() => result.current.handleSaveObject(written));
    expect(project().storyObjects?.map(({ name }) => name)).toEqual(['Lantern']);
    expect(result.current.isObjectFormOpen).toBe(false);
  });
});

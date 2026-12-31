import { useCallback, useMemo, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import type { ObjectsViewContextType } from '../contexts/ObjectsViewContext';
import { selectObjectGroups, selectStoryObjects } from '../features/project/projectSelectors';
import { projectActions } from '../features/project/projectSlice';
import type { ObjectGroup, StoryObject, StoryObjectType } from '../types';
import { useProjectBoundState } from './useProjectBoundState';
import { useTranslation } from './useTranslation';

/** An open form, and what it changes; null for something new. */
interface OpenForm<T> {
  readonly editing: T | null;
}

// QNBS-v3: the form closes when another project takes the place of the one it was opened in; ids can be equal in both.
function useEditForm<T>() {
  const [form, setForm, changeForm] = useProjectBoundState<OpenForm<T>>();
  return {
    isOpen: form !== null,
    editing: form?.editing ?? null,
    openNew: useCallback(() => setForm({ editing: null }), [setForm]),
    openFor: useCallback((editing: T) => setForm({ editing }), [setForm]),
    close: useCallback(() => setForm(null), [setForm]),
    /** The form as it may still be saved; null when its project is gone. */
    ownForm: useCallback(() => changeForm({}), [changeForm]),
  };
}

export function useObjectsView(): ObjectsViewContextType {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const objects = useAppSelector(selectStoryObjects);
  const groups = useAppSelector(selectObjectGroups);

  const [activeTab, setActiveTab] = useState<'objects' | 'groups'>('objects');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string | null>(null);
  const {
    ownForm: ownObjectForm,
    close: closeObjectForm,
    ...objectForm
  } = useEditForm<StoryObject>();
  const { ownForm: ownGroupForm, close: closeGroupForm, ...groupForm } = useEditForm<ObjectGroup>();

  const filteredObjects = useMemo(() => {
    let list = objects;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (o) =>
          o.name.toLowerCase().includes(q) ||
          o.description.toLowerCase().includes(q) ||
          o.type.toLowerCase().includes(q),
      );
    }
    if (selectedGroupFilter === 'ungrouped') {
      list = list.filter((o) => o.groupIds.length === 0);
    } else if (selectedGroupFilter) {
      list = list.filter((o) => o.groupIds.includes(selectedGroupFilter));
    }
    return list;
  }, [objects, searchQuery, selectedGroupFilter]);

  const handleSaveObject = useCallback(
    (data: {
      name: string;
      description: string;
      type: StoryObjectType;
      significance: string;
      notes: string;
    }) => {
      const form = ownObjectForm();
      if (!form) return;
      const now = new Date().toISOString();
      if (form.editing) {
        dispatch(
          projectActions.updateStoryObject({
            id: form.editing.id,
            changes: { ...data, updatedAt: now },
          }),
        );
      } else {
        const newObj: StoryObject = {
          id: uuidv4(),
          groupIds: [],
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        dispatch(projectActions.addStoryObject(newObj));
      }
      closeObjectForm();
    },
    [dispatch, ownObjectForm, closeObjectForm],
  );

  const handleDeleteObject = useCallback(
    (id: string) => {
      dispatch(projectActions.deleteStoryObject(id));
    },
    [dispatch],
  );

  const handleSaveGroup = useCallback(
    (data: { name: string; description: string; color: string }) => {
      const form = ownGroupForm();
      if (!form) return;
      const now = new Date().toISOString();
      if (form.editing) {
        dispatch(
          projectActions.updateObjectGroup({
            id: form.editing.id,
            changes: { ...data, updatedAt: now },
          }),
        );
      } else {
        const newGroup: ObjectGroup = {
          id: uuidv4(),
          objectIds: [],
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        dispatch(projectActions.addObjectGroup(newGroup));
      }
      closeGroupForm();
    },
    [dispatch, ownGroupForm, closeGroupForm],
  );

  const handleDeleteGroup = useCallback(
    (id: string) => {
      dispatch(projectActions.deleteObjectGroup(id));
      if (selectedGroupFilter === id) setSelectedGroupFilter(null);
    },
    [dispatch, selectedGroupFilter],
  );

  const handleAssignToGroup = useCallback(
    (objectId: string, groupId: string) => {
      dispatch(projectActions.assignObjectToGroup({ objectId, groupId }));
    },
    [dispatch],
  );

  const handleRemoveFromGroup = useCallback(
    (objectId: string, groupId: string) => {
      dispatch(projectActions.removeObjectFromGroup({ objectId, groupId }));
    },
    [dispatch],
  );

  const handleCancelForm = useCallback(() => {
    closeObjectForm();
    closeGroupForm();
  }, [closeObjectForm, closeGroupForm]);

  return {
    t,
    objects,
    groups,
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    selectedGroupFilter,
    setSelectedGroupFilter,
    filteredObjects,
    editingObject: objectForm.editing,
    editingGroup: groupForm.editing,
    isObjectFormOpen: objectForm.isOpen,
    isGroupFormOpen: groupForm.isOpen,
    handleAddObject: objectForm.openNew,
    handleEditObject: objectForm.openFor,
    handleSaveObject,
    handleDeleteObject,
    handleAddGroup: groupForm.openNew,
    handleEditGroup: groupForm.openFor,
    handleSaveGroup,
    handleDeleteGroup,
    handleAssignToGroup,
    handleRemoveFromGroup,
    handleCancelForm,
  };
}

import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ReactReduxContext } from 'react-redux';
import { v4 as uuidv4 } from 'uuid';
import { deleteFilesAfterSave } from '../app/deleteFilesAfterSave';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { flushPersistedState } from '../app/persistedStateFlush';
import type { RootState } from '../app/store';
import { appStoreRef } from '../app/storeRef';
import { useTransientUiStore } from '../app/transientUiStore';
import { useToast } from '../components/ui/Toast';
import {
  assertProjectIdentityUnchanged,
  captureActiveProjectIdentity,
  getProjectTargetIdentity,
  getProjectTargetStorageId,
  identityUnchanged,
  isExpectedAiCancellationError,
} from '../features/project/projectIdentity';
import { selectAllWorlds } from '../features/project/projectSelectors';
import { projectActions } from '../features/project/projectSlice';
import {
  canCommitSceneJump,
  type OpenSceneTarget,
} from '../features/project/sceneLocationResolver';
import {
  generateWorldImageThunk,
  generateWorldProfileThunk,
  regenerateWorldFieldThunk,
} from '../features/project/thunks/worldThunks';
import type { WorldHeuristicLabels } from '../services/ai/heuristicFallback/generators/worldGenerator';
import { logger } from '../services/logger';
import { storageService } from '../services/storageService';
import type { View, World, WorldLocation, WorldTimelineEvent } from '../types';
import { useTranslation } from './useTranslation';

export type { OpenSceneTarget };

async function tryFlushBeforeJump(state: RootState): Promise<boolean> {
  try {
    await flushPersistedState(state);
    return true;
  } catch (error) {
    logger.warn('Failed to save changes before opening scene from world location', {
      error: String(error),
    });
    return false;
  }
}

interface UseWorldSceneJumpArgs {
  onNavigate?: ((view: View) => void) | undefined;
  closeAtlas: () => void;
  t: (key: string) => string;
  toastError: (message: string) => void;
}

function isJumpStillCurrent(
  mounted: boolean,
  currentSequence: number,
  activeRequest: number | null,
  requestId: number,
): boolean {
  if (!mounted) return false;
  return currentSequence === requestId && activeRequest === requestId;
}

type LiveStateReader = { getState(): RootState };

function getCapturableJumpIdentity(
  store: LiveStateReader | null,
  onNavigate: ((view: View) => void) | undefined,
  activeRequest: number | null,
): { state: RootState; identity: string } | null {
  if (!store || !onNavigate || activeRequest !== null) return null;
  const state = store.getState();
  const identity = getProjectTargetIdentity(state.project?.present);
  return identity === null ? null : { state, identity };
}

function useWorldSceneJump({ onNavigate, closeAtlas, t, toastError }: UseWorldSceneJumpArgs) {
  // QNBS-v3: read Provider store via context without throwing in isolated hook tests outside <Provider>, falling back to appStoreRef and failing closed if unbound.
  const reduxContext = useContext(ReactReduxContext);
  const store: LiveStateReader | null =
    (reduxContext?.store as LiveStateReader | undefined) ?? appStoreRef.current;
  const [openingSceneId, setOpeningSceneId] = useState<string | null>(null);
  const activeJumpRequestRef = useRef<number | null>(null);
  const jumpSequenceRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      jumpSequenceRef.current += 1;
      activeJumpRequestRef.current = null;
    };
  }, []);

  // QNBS-v3: invalidates any in-flight scene jump so dismissing the atlas, switching worlds, or editing mid-flush can never trigger a stale jump or clear a newer request.
  const invalidatePendingSceneJump = useCallback(() => {
    jumpSequenceRef.current += 1;
    activeJumpRequestRef.current = null;
    setOpeningSceneId(null);
  }, []);

  const commitSceneJump = useCallback(
    (saved: boolean, capturedIdentity: string, target: OpenSceneTarget): boolean => {
      if (!saved) {
        // QNBS-v3: keep WorldAtlas open with edits and focus intact when persistence fails.
        toastError(t('worlds.locations.openSceneFailed'));
        return false;
      }
      // QNBS-v3: recheck project incarnation and world-location-scene binding right before navigating so concurrent switches or edits never jump to a stale scene.
      if (!store || !canCommitSceneJump(store.getState(), capturedIdentity, target)) return false;
      useTransientUiStore.getState().setPendingManuscriptTarget({
        sectionId: target.sectionId,
        projectIdentity: capturedIdentity,
      });
      closeAtlas();
      onNavigate?.('manuscript');
      return true;
    },
    [closeAtlas, onNavigate, store, t, toastError],
  );

  const handleOpenScene = useCallback(
    async (target: OpenSceneTarget): Promise<boolean> => {
      const captured = getCapturableJumpIdentity(store, onNavigate, activeJumpRequestRef.current);
      if (!captured) return false;
      const requestId = jumpSequenceRef.current + 1;
      jumpSequenceRef.current = requestId;
      activeJumpRequestRef.current = requestId;
      setOpeningSceneId(target.sectionId);
      const saved = await tryFlushBeforeJump(captured.state);
      if (
        !isJumpStillCurrent(
          isMountedRef.current,
          jumpSequenceRef.current,
          activeJumpRequestRef.current,
          requestId,
        )
      ) {
        return false;
      }
      activeJumpRequestRef.current = null;
      setOpeningSceneId(null);
      return commitSceneJump(saved, captured.identity, target);
    },
    [commitSceneJump, onNavigate, store],
  );

  return { openingSceneId, invalidatePendingSceneJump, handleOpenScene };
}

function createEmptyWorld(id: string, name: string): World {
  return {
    id,
    name,
    description: '',
    geography: '',
    magicSystem: '',
    culture: '',
    notes: '',
    hasAmbianceImage: false,
    timeline: [],
    locations: [],
  };
}

function createEmptyTimelineEvent(): WorldTimelineEvent {
  return { id: uuidv4(), title: '', era: '', description: '' };
}

function createEmptyLocation(): WorldLocation {
  return { id: uuidv4(), name: '', description: '', type: 'other' };
}

function appendWorldListItem<T>(items: T[] | undefined, item: T): T[] {
  return [...(items ?? []), item];
}

function removeWorldListItem<T extends { id: string }>(items: T[], id: string): T[] {
  return items.filter((item) => item.id !== id);
}

function updateWorldListItem<T extends { id: string }>(
  items: T[],
  id: string,
  patch: Partial<T>,
): T[] {
  return items.map((item) => (item.id === id ? { ...item, ...patch } : item));
}

function useWorldCollections(
  selectedWorld: World | null,
  handleFieldChange: (
    field: keyof World,
    value: string | WorldTimelineEvent[] | WorldLocation[],
  ) => void,
) {
  const addTimelineEvent = useCallback(() => {
    if (!selectedWorld) return;
    handleFieldChange(
      'timeline',
      appendWorldListItem(selectedWorld.timeline, createEmptyTimelineEvent()),
    );
  }, [selectedWorld, handleFieldChange]);

  const deleteTimelineEvent = useCallback(
    (id: string) => {
      if (!selectedWorld) return;
      handleFieldChange('timeline', removeWorldListItem(selectedWorld.timeline, id));
    },
    [selectedWorld, handleFieldChange],
  );

  const handleTimelineChange = useCallback(
    (id: string, field: 'era' | 'description', value: string) => {
      if (!selectedWorld) return;
      handleFieldChange(
        'timeline',
        updateWorldListItem(selectedWorld.timeline, id, { [field]: value }),
      );
    },
    [selectedWorld, handleFieldChange],
  );

  const addLocation = useCallback(() => {
    if (!selectedWorld) return;
    handleFieldChange(
      'locations',
      appendWorldListItem(selectedWorld.locations, createEmptyLocation()),
    );
  }, [selectedWorld, handleFieldChange]);

  const deleteLocation = useCallback(
    (id: string) => {
      if (!selectedWorld) return;
      handleFieldChange('locations', removeWorldListItem(selectedWorld.locations, id));
    },
    [selectedWorld, handleFieldChange],
  );

  const handleLocationChange = useCallback(
    (id: string, field: 'name' | 'description', value: string) => {
      if (!selectedWorld) return;
      handleFieldChange(
        'locations',
        updateWorldListItem(selectedWorld.locations, id, { [field]: value }),
      );
    },
    [selectedWorld, handleFieldChange],
  );

  return {
    addTimelineEvent,
    deleteTimelineEvent,
    handleTimelineChange,
    addLocation,
    deleteLocation,
    handleLocationChange,
  };
}

export interface UseWorldViewOptions {
  onNavigate?: ((view: View) => void) | undefined;
}

export const useWorldView = ({ onNavigate }: UseWorldViewOptions = {}) => {
  const { t, language } = useTranslation();
  const dispatch = useAppDispatch();
  const worlds = useAppSelector(selectAllWorlds);
  const projectId = useAppSelector(
    (state) => getProjectTargetStorageId(state.project.present) ?? 'default',
  );
  const toast = useToast();

  const [selectedWorld, setSelectedWorldState] = useState<World | null>(null);
  const [isAtlasOpen, setIsAtlasOpenState] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [aiConcept, setAiConcept] = useState('');

  const [isGeneratingProfile, setIsGeneratingProfile] = useState(false);
  const [isRegeneratingField, setIsRegeneratingField] = useState<keyof World | null>(null);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [isRefiningImage, setIsRefiningImage] = useState(false);
  const [refinementPrompt, setRefinementPrompt] = useState('');

  const [worldToDelete, setWorldToDeleteState] = useState<World | null>(null);
  const [worldDeleteIdentity, setWorldDeleteIdentity] = useState<string | null>(null);
  const closeAtlasDirect = useCallback(() => setIsAtlasOpenState(false), []);
  const { openingSceneId, invalidatePendingSceneJump, handleOpenScene } = useWorldSceneJump({
    onNavigate,
    closeAtlas: closeAtlasDirect,
    t,
    toastError: toast.error,
  });

  const setIsAtlasOpen = useCallback(
    (open: boolean) => {
      invalidatePendingSceneJump();
      setIsAtlasOpenState(open);
    },
    [invalidatePendingSceneJump],
  );

  const setSelectedWorld = useCallback(
    (world: World | null) => {
      invalidatePendingSceneJump();
      setSelectedWorldState(world);
    },
    [invalidatePendingSceneJump],
  );

  const setWorldToDelete = useCallback((world: World | null) => {
    setWorldToDeleteState(world);
    setWorldDeleteIdentity(world ? captureActiveProjectIdentity() : null);
  }, []);

  // QNBS-v3: Manual add must open the atlas immediately — dispatch-only left users on the grid
  //          with a silent "New World" card and no editor (inconsistent with Characters, which
  //          opens the dossier on manual add). Mirror that flow: create, select, open.
  const handleAddNewManually = useCallback(() => {
    const id = uuidv4();
    const name = t('worlds.newWorldName');
    dispatch(projectActions.addWorld({ id, name }));
    setSelectedWorld(createEmptyWorld(id, name));
    setIsAtlasOpen(true);
  }, [dispatch, setIsAtlasOpen, setSelectedWorld, t]);

  const handleAddNewWithAI = useCallback(() => {
    setIsAiModalOpen(true);
  }, []);

  // QNBS-v3: resolve offline world-profile labels here (the hook has t) so the generator stays pure.
  const buildWorldHeuristicLabels = useCallback((): WorldHeuristicLabels => {
    const concept = aiConcept.trim() || t('outline.heuristic.fallbackIdea');
    const field = (key: string) => t(`worlds.heuristic.${key}`, { concept });
    return {
      name: t('worlds.heuristic.name'),
      description: field('description'),
      geography: field('geography'),
      magicSystem: field('magicSystem'),
      culture: field('culture'),
    };
  }, [aiConcept, t]);

  const handleGenerateProfile = useCallback(async () => {
    setIsGeneratingProfile(true);
    setIsAiModalOpen(false);
    const capturedProjectIdentity = captureActiveProjectIdentity();
    const resultAction = await dispatch(
      generateWorldProfileThunk({
        concept: aiConcept,
        lang: language,
        heuristicLabels: buildWorldHeuristicLabels(),
      }),
    );
    // QNBS-v3: the active project may have changed while this request was in flight -- discard rather than apply a result generated for a different project.
    if (!identityUnchanged(capturedProjectIdentity, captureActiveProjectIdentity())) {
      setIsGeneratingProfile(false);
      setAiConcept('');
      return;
    }

    if (generateWorldProfileThunk.fulfilled.match(resultAction)) {
      dispatch(projectActions.addWorld(resultAction.payload));
      toast.success(t('common.saved'), resultAction.payload.name);
    } else if (!isExpectedAiCancellationError(resultAction.error)) {
      toast.error(t('error.apiErrorTitle'));
    }
    setIsGeneratingProfile(false);
    setAiConcept('');
  }, [dispatch, aiConcept, language, toast, t, buildWorldHeuristicLabels]);

  const handleSelect = useCallback(
    (world: World) => {
      setSelectedWorld(world);
      setIsAtlasOpen(true);
    },
    [setIsAtlasOpen, setSelectedWorld],
  );

  const handleFieldChange = useCallback(
    (field: keyof World, value: string | WorldTimelineEvent[] | WorldLocation[]) => {
      if (selectedWorld) {
        invalidatePendingSceneJump();
        const changes = { [field]: value };
        setSelectedWorldState((w) => (w ? { ...w, ...changes } : null));
        dispatch(projectActions.updateWorld({ id: selectedWorld.id, changes }));
      }
    },
    [dispatch, invalidatePendingSceneJump, selectedWorld],
  );

  const handleRegenerateField = useCallback(
    async (field: keyof World) => {
      if (!selectedWorld) return;
      setIsRegeneratingField(field);
      const capturedProjectIdentity = captureActiveProjectIdentity();
      const resultAction = await dispatch(
        regenerateWorldFieldThunk({ world: selectedWorld, field, lang: language }),
      );
      // QNBS-v3: discard a late-arriving regenerated field if the active project changed while the request was in flight.
      if (!identityUnchanged(capturedProjectIdentity, captureActiveProjectIdentity())) {
        setIsRegeneratingField(null);
        return;
      }

      if (regenerateWorldFieldThunk.fulfilled.match(resultAction)) {
        handleFieldChange(resultAction.payload.field, resultAction.payload.value);
      } else if (!isExpectedAiCancellationError(resultAction.error)) {
        toast.error(t('error.apiErrorTitle'));
      }
      setIsRegeneratingField(null);
    },
    [dispatch, selectedWorld, language, handleFieldChange, toast, t],
  );

  const handleGenerateImage = useCallback(async () => {
    if (!selectedWorld?.description) return;
    setIsGeneratingImage(true);
    const resultAction = await dispatch(
      generateWorldImageThunk({
        worldId: selectedWorld.id,
        description: selectedWorld.description,
        lang: language,
      }),
    );
    if (generateWorldImageThunk.fulfilled.match(resultAction)) {
      setSelectedWorldState((w) => (w ? { ...w, hasAmbianceImage: true } : null));
    } else if (!isExpectedAiCancellationError(resultAction.error)) {
      toast.error(t('worlds.error.imageFailed'));
    }
    setIsGeneratingImage(false);
  }, [dispatch, selectedWorld, language, t, toast]);

  const handleRefineImage = useCallback(async () => {
    if (!selectedWorld || !refinementPrompt) return;
    setIsRefiningImage(true);
    const description = `${selectedWorld.description}. Refinement: ${refinementPrompt}`;
    const resultAction = await dispatch(
      generateWorldImageThunk({ worldId: selectedWorld.id, description, lang: language }),
    );
    if (
      !generateWorldImageThunk.fulfilled.match(resultAction) &&
      !isExpectedAiCancellationError(resultAction.error)
    ) {
      toast.error(t('worlds.error.imageFailed'));
    }
    setRefinementPrompt('');
    setIsRefiningImage(false);
  }, [dispatch, selectedWorld, refinementPrompt, language, t, toast]);

  const {
    addTimelineEvent,
    deleteTimelineEvent,
    handleTimelineChange,
    addLocation,
    deleteLocation,
    handleLocationChange,
  } = useWorldCollections(selectedWorld, handleFieldChange);

  const handleDelete = useCallback(
    (id: string) => {
      const world = worlds.find((w) => w.id === id);
      if (world) setWorldToDelete(world);
    },
    [worlds, setWorldToDelete],
  );

  const confirmDelete = useCallback(async () => {
    if (worldToDelete) {
      // QNBS-v3: [Delete intent identity / Reject a dialog opened in another incarnation / Preserve destructive-action authority]
      if (!identityUnchanged(worldDeleteIdentity, captureActiveProjectIdentity())) {
        setWorldToDeleteState(null);
        setWorldDeleteIdentity(null);
        setIsAtlasOpen(false);
        setSelectedWorld(null);
        return;
      }
      const deletingWorld = worldToDelete;
      dispatch(projectActions.deleteWorld(deletingWorld.id));
      setWorldToDelete(null);
      setIsAtlasOpen(false);
      setSelectedWorld(null);
      toast.info(t('worlds.deleteLabel', { name: deletingWorld.name }));
      // QNBS-v3: the real delete API, not saveImage(id, '') -- an empty-string save only overwrote the project-qualified key, leaving any pre-qualification legacy blob for this id intact and resurfacable via getImage's fallback.
      await deleteFilesAfterSave({
        getState: () => appStoreRef.current?.getState(),
        isUnused: (state) =>
          identityUnchanged(worldDeleteIdentity, captureActiveProjectIdentity()) &&
          !state.project.present?.data?.worlds.entities[deletingWorld.id],
        remove: () =>
          storageService.deleteImage(deletingWorld.id, projectId, (): undefined => {
            assertProjectIdentityUnchanged(
              worldDeleteIdentity,
              captureActiveProjectIdentity(),
              'world image deletion',
            );
            return undefined;
          }),
      });
    }
  }, [
    dispatch,
    worldToDelete,
    worldDeleteIdentity,
    toast,
    t,
    projectId,
    setWorldToDelete,
    setIsAtlasOpen,
    setSelectedWorld,
  ]);

  return {
    t,
    worlds,
    selectedWorld,
    setSelectedWorld,
    isAtlasOpen,
    setIsAtlasOpen,
    isAiModalOpen,
    setIsAiModalOpen,
    aiConcept,
    setAiConcept,
    isGeneratingProfile,
    isRegeneratingField,
    isGeneratingImage,
    isRefiningImage,
    refinementPrompt,
    setRefinementPrompt,
    worldToDelete,
    setWorldToDelete,
    handleAddNewManually,
    handleAddNewWithAI,
    handleGenerateProfile,
    handleSelect,
    handleFieldChange,
    handleRegenerateField,
    handleGenerateImage,
    handleRefineImage,
    handleDelete,
    confirmDelete,
    // Timeline & Location
    addTimelineEvent,
    deleteTimelineEvent,
    handleTimelineChange,
    addLocation,
    deleteLocation,
    handleLocationChange,
    canOpenScene: Boolean(onNavigate),
    openingSceneId,
    handleOpenScene,
  };
};

export type UseWorldViewReturnType = ReturnType<typeof useWorldView>;

import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from 'react-redux';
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
  generateWorldImageThunk,
  generateWorldProfileThunk,
  regenerateWorldFieldThunk,
} from '../features/project/thunks/worldThunks';
import type { WorldHeuristicLabels } from '../services/ai/heuristicFallback/generators/worldGenerator';
import { logger } from '../services/logger';
import { storageService } from '../services/storageService';
import type { View, World, WorldLocation, WorldTimelineEvent } from '../types';
import { useTranslation } from './useTranslation';

export interface UseWorldViewOptions {
  onNavigate?: ((view: View) => void) | undefined;
}

export const useWorldView = ({ onNavigate }: UseWorldViewOptions = {}) => {
  const { t, language } = useTranslation();
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const worlds = useAppSelector(selectAllWorlds);
  const projectId = useAppSelector(
    (state) => getProjectTargetStorageId(state.project.present) ?? 'default',
  );
  const toast = useToast();

  const [selectedWorld, setSelectedWorld] = useState<World | null>(null);
  const [isAtlasOpen, setIsAtlasOpen] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [aiConcept, setAiConcept] = useState('');

  const [isGeneratingProfile, setIsGeneratingProfile] = useState(false);
  const [isRegeneratingField, setIsRegeneratingField] = useState<keyof World | null>(null);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [isRefiningImage, setIsRefiningImage] = useState(false);
  const [refinementPrompt, setRefinementPrompt] = useState('');

  const [worldToDelete, setWorldToDeleteState] = useState<World | null>(null);
  const [worldDeleteIdentity, setWorldDeleteIdentity] = useState<string | null>(null);
  const [openingSceneId, setOpeningSceneId] = useState<string | null>(null);
  const openingSceneRef = useRef(false);
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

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
    setSelectedWorld({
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
    });
    setIsAtlasOpen(true);
  }, [dispatch, t]);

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

  const handleSelect = useCallback((world: World) => {
    setSelectedWorld(world);
    setIsAtlasOpen(true);
  }, []);

  const handleFieldChange = useCallback(
    (field: keyof World, value: string | WorldTimelineEvent[] | WorldLocation[]) => {
      if (selectedWorld) {
        const changes = { [field]: value };
        setSelectedWorld((w) => (w ? { ...w, ...changes } : null));
        dispatch(projectActions.updateWorld({ id: selectedWorld.id, changes }));
      }
    },
    [dispatch, selectedWorld],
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
      setSelectedWorld((w) => (w ? { ...w, hasAmbianceImage: true } : null));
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

  // Timeline and Location Handlers
  const addTimelineEvent = useCallback(() => {
    if (!selectedWorld) return;
    const newEvent: WorldTimelineEvent = { id: uuidv4(), title: '', era: '', description: '' };
    handleFieldChange('timeline', [...(selectedWorld.timeline || []), newEvent]);
  }, [selectedWorld, handleFieldChange]);

  const deleteTimelineEvent = useCallback(
    (id: string) => {
      if (!selectedWorld) return;
      handleFieldChange(
        'timeline',
        selectedWorld.timeline.filter((e) => e.id !== id),
      );
    },
    [selectedWorld, handleFieldChange],
  );

  const handleTimelineChange = useCallback(
    (id: string, field: 'era' | 'description', value: string) => {
      if (!selectedWorld) return;
      handleFieldChange(
        'timeline',
        selectedWorld.timeline.map((e) => (e.id === id ? { ...e, [field]: value } : e)),
      );
    },
    [selectedWorld, handleFieldChange],
  );

  const addLocation = useCallback(() => {
    if (!selectedWorld) return;
    const newLoc: WorldLocation = { id: uuidv4(), name: '', description: '', type: 'other' };
    handleFieldChange('locations', [...(selectedWorld.locations || []), newLoc]);
  }, [selectedWorld, handleFieldChange]);

  const deleteLocation = useCallback(
    (id: string) => {
      if (!selectedWorld) return;
      handleFieldChange(
        'locations',
        selectedWorld.locations.filter((l) => l.id !== id),
      );
    },
    [selectedWorld, handleFieldChange],
  );

  const handleLocationChange = useCallback(
    (id: string, field: 'name' | 'description', value: string) => {
      if (!selectedWorld) return;
      handleFieldChange(
        'locations',
        selectedWorld.locations.map((l) => (l.id === id ? { ...l, [field]: value } : l)),
      );
    },
    [selectedWorld, handleFieldChange],
  );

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
  }, [dispatch, worldToDelete, worldDeleteIdentity, toast, t, projectId, setWorldToDelete]);

  const handleOpenScene = useCallback(
    async (sectionId: string): Promise<boolean> => {
      if (!onNavigate || openingSceneRef.current) return false;
      const initialState = store.getState();
      const capturedIdentity = getProjectTargetIdentity(initialState.project?.present);
      if (capturedIdentity === null) return false;
      openingSceneRef.current = true;
      setOpeningSceneId(sectionId);
      try {
        await flushPersistedState(initialState);
      } catch (error) {
        // QNBS-v3: keep WorldAtlas open with edits and focus intact when persistence fails before leaving.
        logger.warn('Failed to save changes before opening scene from world location', {
          error: String(error),
        });
        if (isMountedRef.current) toast.error(t('worlds.locations.openSceneFailed'));
        return false;
      } finally {
        openingSceneRef.current = false;
        if (isMountedRef.current) setOpeningSceneId(null);
      }
      if (!isMountedRef.current) return false;
      // QNBS-v3: recheck project incarnation and section existence right before navigating so concurrent project switches or deletions never jump to a wrong or missing scene.
      const liveState = store.getState();
      const liveIdentity = getProjectTargetIdentity(liveState.project?.present);
      if (!identityUnchanged(capturedIdentity, liveIdentity)) return false;
      const liveManuscript = liveState.project?.present?.data?.manuscript ?? [];
      if (!liveManuscript.some((section) => section.id === sectionId)) return false;

      useTransientUiStore
        .getState()
        .setPendingManuscriptTarget({ sectionId, projectIdentity: capturedIdentity });
      setIsAtlasOpen(false);
      onNavigate('manuscript');
      return true;
    },
    [onNavigate, store, t, toast],
  );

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

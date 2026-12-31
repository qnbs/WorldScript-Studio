import { useCallback, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { deleteFilesAfterSave } from '../app/deleteFilesAfterSave';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { appStoreRef } from '../app/storeRef';
import { useToast } from '../components/ui/Toast';
import {
  assertProjectIdentityUnchanged,
  captureActiveProjectIdentity,
  getProjectTargetStorageId,
  identityUnchanged,
  isExpectedAiCancellationError,
} from '../features/project/projectIdentity';
import { selectAllCharacters } from '../features/project/projectSelectors';
import { projectActions } from '../features/project/projectSlice';
import {
  generateCharacterPortraitThunk,
  generateCharacterProfileThunk,
  regenerateCharacterFieldThunk,
} from '../features/project/thunks/characterThunks';
import type { CharacterHeuristicLabels } from '../services/ai/heuristicFallback/generators/characterGenerator';
import { storageService } from '../services/storageService';
import type { Character } from '../types';
import { useProjectBoundState } from './useProjectBoundState';
import { useTranslation } from './useTranslation';

export const useCharacterView = () => {
  const { t, language } = useTranslation();
  const dispatch = useAppDispatch();
  const characters = useAppSelector(selectAllCharacters);
  const projectId = useAppSelector(
    (state) => getProjectTargetStorageId(state.project.present) ?? 'default',
  );
  const toast = useToast();

  const [selectedCharacter, setSelectedCharacter, changeSelectedCharacter] =
    useProjectBoundState<Character>();
  const [isDossierOpen, setIsDossierOpen] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [aiConcept, setAiConcept] = useState('');

  const [isGeneratingProfile, setIsGeneratingProfile] = useState(false);
  const [isRegeneratingField, setIsRegeneratingField] = useState<keyof Character | null>(null);
  const [isGeneratingPortrait, setIsGeneratingPortrait] = useState(false);
  const [isRefiningPortrait, setIsRefiningPortrait] = useState(false);
  const [refinementPrompt, setRefinementPrompt] = useState('');
  const [portraitStyle, setPortraitStyle] = useState('digital painting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [characterToDelete, setCharacterToDeleteState] = useState<Character | null>(null);
  const [characterDeleteIdentity, setCharacterDeleteIdentity] = useState<string | null>(null);

  const setCharacterToDelete = useCallback((character: Character | null) => {
    setCharacterToDeleteState(character);
    setCharacterDeleteIdentity(character ? captureActiveProjectIdentity() : null);
  }, []);

  const handleSelect = useCallback(
    (character: Character) => {
      setSelectedCharacter(character);
      setIsDossierOpen(true);
    },
    [setSelectedCharacter],
  );

  // QNBS-v3: Manual add must open the dossier immediately — dispatch-only left users on an empty grid and broke E2E + discoverability.
  const handleAddNewManually = useCallback(() => {
    const id = uuidv4();
    const name = t('characters.newCharacterName');
    dispatch(projectActions.addCharacter({ id, name }));
    handleSelect({
      id,
      name,
      backstory: '',
      motivation: '',
      appearance: '',
      personalityTraits: '',
      flaws: '',
      notes: '',
      hasAvatar: false,
      characterArc: '',
      relationships: '',
    });
  }, [dispatch, handleSelect, t]);

  const handleAddNewWithAI = useCallback(() => {
    setIsAiModalOpen(true);
  }, []);

  // QNBS-v3: resolve offline character-profile labels here (the hook has t) so the generator stays pure.
  const buildCharacterHeuristicLabels = useCallback((): CharacterHeuristicLabels => {
    const concept = aiConcept.trim() || t('outline.heuristic.fallbackIdea');
    const field = (key: string) => t(`characters.heuristic.${key}`, { concept });
    return {
      name: t('characters.heuristic.name'),
      backstory: field('backstory'),
      motivation: field('motivation'),
      appearance: field('appearance'),
      personalityTraits: field('personalityTraits'),
      flaws: field('flaws'),
      characterArc: field('characterArc'),
      relationships: field('relationships'),
    };
  }, [aiConcept, t]);

  const handleGenerateProfile = useCallback(async () => {
    setIsGeneratingProfile(true);
    setIsAiModalOpen(false);

    const capturedProjectIdentity = captureActiveProjectIdentity();
    const resultAction = await dispatch(
      generateCharacterProfileThunk({
        concept: aiConcept,
        lang: language,
        heuristicLabels: buildCharacterHeuristicLabels(),
      }),
    );
    // QNBS-v3: the active project may have changed while this request was in flight (e.g. New Project/import/restore elsewhere in the still-mounted app) -- discard rather than apply a result generated for a different project.
    if (!identityUnchanged(capturedProjectIdentity, captureActiveProjectIdentity())) {
      setIsGeneratingProfile(false);
      setAiConcept('');
      return;
    }

    if (generateCharacterProfileThunk.fulfilled.match(resultAction)) {
      const newChar = resultAction.payload;
      dispatch(projectActions.addCharacter(newChar));
      toast.success(t('common.saved'), newChar.name);
      // QNBS-v3: duplicate/superseded AI work is expected control flow and must not surface as failure UX.
    } else if (!isExpectedAiCancellationError(resultAction.error)) {
      toast.error(t('error.apiErrorTitle'), t('error.apiErrorDescription'));
    }

    setIsGeneratingProfile(false);
    setAiConcept('');
  }, [dispatch, aiConcept, language, toast, t, buildCharacterHeuristicLabels]);

  const handleFieldChange = useCallback(
    (field: keyof Character, value: string) => {
      const changes = { [field]: value };
      const character = changeSelectedCharacter(changes);
      if (character) dispatch(projectActions.updateCharacter({ id: character.id, changes }));
    },
    [changeSelectedCharacter, dispatch],
  );

  const handleRegenerateField = useCallback(
    async (field: keyof Character) => {
      if (!selectedCharacter) return;
      setIsRegeneratingField(field);
      const capturedProjectIdentity = captureActiveProjectIdentity();
      const resultAction = await dispatch(
        regenerateCharacterFieldThunk({ character: selectedCharacter, field, lang: language }),
      );
      // QNBS-v3: discard a late-arriving regenerated field if the active project changed while the request was in flight.
      if (!identityUnchanged(capturedProjectIdentity, captureActiveProjectIdentity())) {
        setIsRegeneratingField(null);
        return;
      }

      if (regenerateCharacterFieldThunk.fulfilled.match(resultAction)) {
        handleFieldChange(resultAction.payload.field, resultAction.payload.value);
      } else if (!isExpectedAiCancellationError(resultAction.error)) {
        toast.error(t('error.apiErrorTitle'));
      }
      setIsRegeneratingField(null);
    },
    [dispatch, selectedCharacter, language, handleFieldChange, toast, t],
  );

  const handleGeneratePortrait = useCallback(async () => {
    if (!selectedCharacter?.appearance) return;
    setIsGeneratingPortrait(true);
    setErrorMessage(null);
    const resultAction = await dispatch(
      generateCharacterPortraitThunk({
        characterId: selectedCharacter.id,
        description: selectedCharacter.appearance,
        style: portraitStyle,
        lang: language,
      }),
    );
    if (generateCharacterPortraitThunk.fulfilled.match(resultAction)) {
      // QNBS-v3: only fulfilled generation may mark the local selection as having an avatar.
      setSelectedCharacter((c) => (c ? { ...c, hasAvatar: true } : null));
    } else if (!isExpectedAiCancellationError(resultAction.error)) {
      const errorText = t('characters.error.portraitFailed');
      setErrorMessage(errorText);
      toast.error(errorText);
    }
    setIsGeneratingPortrait(false);
  }, [dispatch, selectedCharacter, setSelectedCharacter, portraitStyle, language, t, toast]);

  const handleRefinePortrait = useCallback(async () => {
    if (!selectedCharacter || !refinementPrompt) return;
    setIsRefiningPortrait(true);
    const description = `${selectedCharacter.appearance}. Refinement: ${refinementPrompt}`;
    const resultAction = await dispatch(
      generateCharacterPortraitThunk({
        characterId: selectedCharacter.id,
        description,
        lang: language,
      }),
    );
    if (
      !generateCharacterPortraitThunk.fulfilled.match(resultAction) &&
      !isExpectedAiCancellationError(resultAction.error)
    ) {
      const errorText = t('characters.error.portraitFailed');
      setErrorMessage(errorText);
      toast.error(errorText);
    }
    setRefinementPrompt('');
    setIsRefiningPortrait(false);
  }, [dispatch, selectedCharacter, refinementPrompt, language, t, toast]);

  const handleDelete = useCallback(
    (id: string) => {
      const char = characters.find((c) => c.id === id);
      if (char) setCharacterToDelete(char);
    },
    [characters, setCharacterToDelete],
  );

  const confirmDelete = useCallback(async () => {
    if (characterToDelete) {
      // QNBS-v3: [Delete intent identity / Reject a dialog opened in another incarnation / Preserve destructive-action authority]
      if (!identityUnchanged(characterDeleteIdentity, captureActiveProjectIdentity())) {
        setCharacterToDeleteState(null);
        setCharacterDeleteIdentity(null);
        setIsDossierOpen(false);
        setSelectedCharacter(null);
        return;
      }
      const deletingCharacter = characterToDelete;
      dispatch(projectActions.deleteCharacter(deletingCharacter.id));
      setCharacterToDelete(null);
      setIsDossierOpen(false);
      setSelectedCharacter(null);
      toast.info(t('characters.deleteLabel', { name: deletingCharacter.name }));
      // QNBS-v3: the real delete API, not saveImage(id, '') -- an empty-string save only overwrote the project-qualified key, leaving any pre-qualification legacy blob for this id intact and resurfacable via getImage's fallback.
      await deleteFilesAfterSave({
        getState: () => appStoreRef.current?.getState(),
        isUnused: (state) =>
          identityUnchanged(characterDeleteIdentity, captureActiveProjectIdentity()) &&
          !state.project.present?.data?.characters.entities[deletingCharacter.id],
        remove: () =>
          storageService.deleteImage(deletingCharacter.id, projectId, (): undefined => {
            assertProjectIdentityUnchanged(
              characterDeleteIdentity,
              captureActiveProjectIdentity(),
              'character image deletion',
            );
            return undefined;
          }),
      });
    }
  }, [
    dispatch,
    characterToDelete,
    characterDeleteIdentity,
    toast,
    t,
    projectId,
    setCharacterToDelete,
    setSelectedCharacter,
  ]);

  return {
    t,
    characters,
    selectedCharacter,
    setSelectedCharacter,
    isDossierOpen,
    setIsDossierOpen,
    isAiModalOpen,
    setIsAiModalOpen,
    aiConcept,
    setAiConcept,
    isGeneratingProfile,
    isRegeneratingField,
    isGeneratingPortrait,
    isRefiningPortrait,
    refinementPrompt,
    setRefinementPrompt,
    portraitStyle,
    setPortraitStyle,
    characterToDelete,
    setCharacterToDelete,
    handleAddNewManually,
    handleAddNewWithAI,
    handleGenerateProfile,
    handleSelect,
    handleFieldChange,
    handleRegenerateField,
    handleGeneratePortrait,
    handleRefinePortrait,
    handleDelete,
    confirmDelete,
    errorMessage,
  };
};

export type UseCharacterViewReturnType = ReturnType<typeof useCharacterView>;

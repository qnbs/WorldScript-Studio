import { type MutableRefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'react-redux';
import type { RootState } from '../app/store';
import { type PendingManuscriptTarget, useTransientUiStore } from '../app/transientUiStore';
import { getProjectTargetIdentity, identityUnchanged } from '../features/project/projectIdentity';
import {
  findUniqueManuscriptSection,
  selectAddressableSection,
} from '../features/project/sceneLocationResolver';
import type { StorySection } from '../types';

function resolvePendingSectionId(
  pending: PendingManuscriptTarget | null,
  projectIdentity: string | null,
  manuscript: readonly StorySection[],
): string | null {
  if (!pending) return null;
  if (!identityUnchanged(pending.projectIdentity, projectIdentity)) return null;
  return findUniqueManuscriptSection(manuscript, pending.sectionId)?.id ?? null;
}

function scheduleEditorFocus(
  editorRef: MutableRefObject<HTMLTextAreaElement | null>,
): (() => void) | undefined {
  // QNBS-v3: focus synchronously when editor is mounted, with one rAF fallback for lazy mount so App's rAF landmark focus preserves editor focus.
  if (editorRef.current) {
    editorRef.current.focus();
    return undefined;
  }
  const frameId = requestAnimationFrame(() => {
    editorRef.current?.focus();
  });
  return () => cancelAnimationFrame(frameId);
}

function initialSelection(manuscript: readonly StorySection[], projectIdentity: string | null) {
  const ui = useTransientUiStore.getState();
  const previous =
    ui.pendingManuscriptTarget?.projectIdentity === projectIdentity &&
    identityUnchanged(ui.activeSectionProjectIdentity, projectIdentity)
      ? ui.activeSectionId
      : null;
  const pending = resolvePendingSectionId(ui.pendingManuscriptTarget, projectIdentity, manuscript);
  return { id: pending ?? previous ?? manuscript[0]?.id ?? null, projectIdentity };
}

export function useManuscriptSelection(
  manuscript: readonly StorySection[],
  projectIdentity: string | null,
) {
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const setGlobalActiveSectionId = useTransientUiStore((s) => s.setActiveSectionId);
  const [selection, setSelection] = useState(() => initialSelection(manuscript, projectIdentity));
  const requestedId = selection.projectIdentity === projectIdentity ? selection.id : null;
  const activeSection = useMemo(
    () => selectAddressableSection(manuscript, requestedId),
    [manuscript, requestedId],
  );
  const activeSectionId = activeSection?.id ?? null;
  const setActiveSectionId = useCallback(
    (id: string | null) => {
      if (id !== null && !findUniqueManuscriptSection(manuscript, id)) return;
      setSelection({ id, projectIdentity });
    },
    [manuscript, projectIdentity],
  );

  useEffect(() => {
    setGlobalActiveSectionId(activeSectionId, projectIdentity);
    if (selection.id !== activeSectionId || selection.projectIdentity !== projectIdentity) {
      setSelection({ id: activeSectionId, projectIdentity });
    }
  }, [activeSectionId, projectIdentity, selection, setGlobalActiveSectionId]);

  usePendingSceneJump(manuscript, projectIdentity, setActiveSectionId, editorRef);
  const canEditSection = useSectionWriteGuard(activeSection, manuscript, projectIdentity);
  return { activeSection, activeSectionId, setActiveSectionId, editorRef, canEditSection };
}

function useSectionWriteGuard(
  activeSection: StorySection | undefined,
  manuscript: readonly StorySection[],
  projectIdentity: string | null,
) {
  const store = useStore<RootState>();
  // QNBS-v3: a queued input can outlive its selection. Reuse the proven immutable snapshot on normal keystrokes.
  return useCallback(
    (id: string) => {
      const live = store.getState().project.present;
      if (activeSection?.id !== id) return false;
      if (useTransientUiStore.getState().activeSectionId !== id) return false;
      if (!identityUnchanged(projectIdentity, getProjectTargetIdentity(live))) return false;
      return (
        live.data.manuscript === manuscript ||
        findUniqueManuscriptSection(live.data.manuscript, id) === activeSection
      );
    },
    [activeSection, manuscript, projectIdentity, store],
  );
}

function usePendingSceneJump(
  manuscript: readonly StorySection[],
  projectIdentity: string | null,
  setActiveSectionId: (id: string) => void,
  editorRef: MutableRefObject<HTMLTextAreaElement | null>,
) {
  const pendingManuscriptTarget = useTransientUiStore((s) => s.pendingManuscriptTarget);
  const setPendingManuscriptTarget = useTransientUiStore((s) => s.setPendingManuscriptTarget);
  useEffect(() => {
    if (!pendingManuscriptTarget) return;
    setPendingManuscriptTarget(null);
    const targetId = resolvePendingSectionId(pendingManuscriptTarget, projectIdentity, manuscript);
    if (!targetId) return;
    setActiveSectionId(targetId);
    return scheduleEditorFocus(editorRef);
  }, [
    pendingManuscriptTarget,
    projectIdentity,
    manuscript,
    setPendingManuscriptTarget,
    setActiveSectionId,
    editorRef,
  ]);
}

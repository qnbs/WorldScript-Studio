import { type MutableRefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { useTransientUiStore } from '../app/transientUiStore';
import { useToast } from '../components/ui/Toast';
import {
  captureActiveProjectIdentity,
  getProjectTargetIdentity,
  identityUnchanged,
  isExpectedAiCancellationError,
  isStaleProjectOperationError,
} from '../features/project/projectIdentity';
import {
  selectAllCharacters,
  selectAllWorlds,
  selectProjectData,
} from '../features/project/projectSelectors';
import { projectActions } from '../features/project/projectSlice';
import { findUniqueManuscriptSection } from '../features/project/sceneLocationResolver';
import {
  generateLoglineSuggestionsThunk,
  generateSceneImageThunk,
  proofreadTextThunk,
} from '../features/project/thunks/writingThunks';
import { countWords } from '../services/wordCount';
import type { Character, StorySection, View, World } from '../types';
import { useTranslation } from './useTranslation';

// Helper to get cursor coords in textarea. This is a robust way to handle it.
const getCursorXY = (input: HTMLTextAreaElement, selectionPoint: number) => {
  const mirror = document.createElement('div');
  const style = getComputedStyle(input);

  // Properties that affect layout and position
  const props: (keyof CSSStyleDeclaration)[] = [
    'width',
    'height',
    'font',
    'lineHeight',
    'padding',
    'border',
    'textIndent',
    'whiteSpace',
    'wordWrap',
    'wordBreak',
    'letterSpacing',
    'textAlign',
  ];
  props.forEach((prop) => {
    const key = prop as string;
    const value = style.getPropertyValue(key);
    if (value) {
      mirror.style.setProperty(key, value);
    }
  });

  // Make it invisible and position it off-screen
  mirror.style.position = 'absolute';
  mirror.style.left = '-9999px';
  mirror.style.top = '0px';
  mirror.style.height = 'auto'; // allow it to grow

  document.body.appendChild(mirror);

  mirror.textContent = input.value.substring(0, selectionPoint);

  const marker = document.createElement('span');
  marker.textContent = '|'; // Use a character to prevent collapsing
  mirror.appendChild(marker);

  const inputRect = input.getBoundingClientRect();
  const markerRect = marker.getBoundingClientRect();

  document.body.removeChild(mirror);

  // Calculate position relative to the textarea, accounting for scroll
  return {
    top: markerRect.top - inputRect.top + input.scrollTop,
    left: markerRect.left - inputRect.left + input.scrollLeft,
    height: markerRect.height,
  };
};

type Mention = (Character & { type: 'character' }) | (World & { type: 'world' });

// QNBS-v3 (#1348): keeps the empty list as it is, because a new one would render the whole view again on every key.
const withoutMentions = (current: Mention[]): Mention[] => (current.length === 0 ? current : []);

const LONGEST_NAME = 100;

interface ProofreadSuggestion {
  original: string;
  suggestion: string;
  explanation: string;
}
interface PlacedSuggestion extends ProofreadSuggestion {
  /** Where the passage was in the checked text; -1 if the answer quotes something that is not there. */
  at: number;
}

/** An answer only quotes the passages, in reading order; the same words can stand in several places. */
function placeSuggestions(text: string, found: readonly ProofreadSuggestion[]): PlacedSuggestion[] {
  let from = 0;
  return found.map((suggestion) => {
    const next = text.indexOf(suggestion.original, from);
    const at = next < 0 ? text.indexOf(suggestion.original) : next;
    if (next >= 0) from = next + suggestion.original.length;
    return { ...suggestion, at };
  });
}

/** The passage at its place, or wherever it moved to as long as there is only one like it. */
function placeOfSuggestion(text: string, { original, at }: PlacedSuggestion): number {
  if (at >= 0 && text.startsWith(original, at)) return at;
  const first = text.indexOf(original);
  return first === text.lastIndexOf(original) ? first : -1;
}

/** The "@name" or "#place" that ends at the cursor. Only the last few letters are read, not the whole chapter. */
export function mentionBefore(text: string, cursor: number): RegExpMatchArray | null {
  let start = cursor;
  const first = Math.max(0, cursor - LONGEST_NAME);
  while (start > first && /[\w\s]/.test(text[start - 1] ?? '')) start -= 1;
  if (start === 0) return null;
  const match = text.slice(start - 1, cursor).match(/^([@#])([\w\s]*)$/);
  if (match) match.index = start - 1;
  return match;
}

type ProofreadTarget = { sectionId: string | null; projectIdentity: string | null };

// QNBS-v3: extracted out of handleProofread (CodeScene flagged its nested branching) -- true when any of the three staleness dimensions changed since dispatch, and clears loading itself but only if no newer request has already taken over by counter.
function isProofreadResultStale(
  proofreadRequestRef: MutableRefObject<number>,
  requestId: number,
  proofreadTargetRef: MutableRefObject<ProofreadTarget>,
  requestTarget: ProofreadTarget,
  capturedProjectIdentity: string | null,
  setIsProofreading: (value: boolean) => void,
): boolean {
  const stale =
    proofreadRequestRef.current !== requestId ||
    proofreadTargetRef.current !== requestTarget ||
    !identityUnchanged(capturedProjectIdentity, captureActiveProjectIdentity());
  if (stale && proofreadRequestRef.current === requestId) setIsProofreading(false);
  return stale;
}

function resolvePendingSectionId(
  pending: { sectionId: string; projectIdentity: string | null } | null,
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

export const useManuscriptView = ({ onNavigate }: { onNavigate: (view: View) => void }) => {
  const { t, language } = useTranslation();
  const dispatch = useAppDispatch();
  const project = useAppSelector(selectProjectData);
  const projectIdentity = useAppSelector((state) =>
    getProjectTargetIdentity(state.project.present),
  );
  const manuscript = useAppSelector((state) => state.project.present.data.manuscript);
  const characters = useAppSelector(selectAllCharacters);
  const worlds = useAppSelector(selectAllWorlds);
  const toast = useToast();

  const [activeSectionId, setActiveSectionId] = useState<string | null>(() => {
    const pendingId = resolvePendingSectionId(
      useTransientUiStore.getState().pendingManuscriptTarget,
      projectIdentity,
      manuscript,
    );
    return pendingId ?? manuscript?.[0]?.id ?? null;
  });
  const pendingManuscriptTarget = useTransientUiStore((s) => s.pendingManuscriptTarget);
  const setPendingManuscriptTarget = useTransientUiStore((s) => s.setPendingManuscriptTarget);
  // QNBS-v3: Phase 2 — publish activeSectionId to transient store so InlineAnnotationLayer
  // and the copilot apply-flow can read it without prop-drilling through unrelated views.
  const setGlobalActiveSectionId = useTransientUiStore((s) => s.setActiveSectionId);
  useEffect(() => {
    setGlobalActiveSectionId(activeSectionId ?? manuscript?.[0]?.id ?? null);
  }, [activeSectionId, manuscript, setGlobalActiveSectionId]);

  useEffect(() => {
    if (!pendingManuscriptTarget) return;
    setPendingManuscriptTarget(null);
    const targetId = resolvePendingSectionId(pendingManuscriptTarget, projectIdentity, manuscript);
    if (!targetId) return;
    setActiveSectionId(targetId);
    return scheduleEditorFocus(editorRef);
  }, [pendingManuscriptTarget, projectIdentity, manuscript, setPendingManuscriptTarget]);
  const [isLoglineModalOpen, setIsLoglineModalOpen] = useState(false);
  const [loglineSuggestions, setLoglineSuggestions] = useState<string[]>([]);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [detailsTab, setDetailsTab] = useState<'chapter' | 'ai' | 'project'>('chapter');
  const [isProofreading, setIsProofreading] = useState(false);
  const [isProofread, setIsProofread] = useState(false);
  const [proofreadSuggestions, setProofreadSuggestions] = useState<PlacedSuggestion[]>([]);
  const [isSceneVisualizing, setIsSceneVisualizing] = useState(false);
  const [sceneImagePreviewUrl, setSceneImagePreviewUrl] = useState<string | null>(null);
  const loglineRequestRef = useRef(0);
  // QNBS-v3: frozen at successful-generation time (not resynced on every render) so selectLogline() can independently detect that the live identity has since diverged from the one that produced these suggestions.
  const loglineGeneratedForIdentityRef = useRef<string | null>(null);
  // QNBS-v3: genuinely read in the invalidation effect below (compare-against-previous-value), not merely a trigger-only dependency, so no lint suppression is needed for it -- mirrors useExportView.ts's synopsis effect.
  const prevLoglineIdentityRef = useRef(projectIdentity);
  const proofreadRequestRef = useRef(0);
  // QNBS-v3: same mid-flight-race guard shape as sceneVisualizationTargetRef below -- a fresh object each time the invalidation effect runs, compared by reference.
  const proofreadTargetRef = useRef({ sectionId: activeSectionId, projectIdentity });
  // QNBS-v3: frozen at successful-generation time, mirroring loglineGeneratedForIdentityRef -- applyProofreadSuggestion must independently detect staleness, not only rely on proofreadTargetRef (which is resynced on every invalidation, not frozen at generation time).
  const proofreadGeneratedForRef = useRef<{
    sectionId: string | null;
    projectIdentity: string | null;
  }>({ sectionId: null, projectIdentity: null });
  const sceneVisualizationRequestRef = useRef(0);
  const sceneVisualizationTargetRef = useRef({
    sectionId: activeSectionId,
    projectIdentity,
  });

  // Drag and drop state
  const draggedItem = useRef<number | null>(null);
  const dragOverItem = useRef<number | null>(null);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);

  // Mention state
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [mentionPosition, setMentionPosition] = useState<{ top: number; left: number } | null>(
    null,
  );
  const editorRef = useRef<HTMLTextAreaElement>(null);

  const activeSection = useMemo(() => {
    const currentActiveId = activeSectionId || manuscript?.[0]?.id;
    return manuscript.find((s) => s.id === currentActiveId) || manuscript?.[0];
  }, [activeSectionId, manuscript]);

  // QNBS-v3: the RESOLVED section, not the raw stored id -- another view can delete the active section directly (bypassing this hook's own handleDeleteSection), leaving activeSection to fall back to manuscript[0] while activeSectionId still names the deleted section.
  const resolvedActiveSectionId = activeSection?.id ?? null;

  // QNBS-v3: changing the visualization target or project incarnation invalidates pending results.
  useEffect(() => {
    sceneVisualizationTargetRef.current = { sectionId: activeSectionId, projectIdentity };
    sceneVisualizationRequestRef.current += 1;
    setSceneImagePreviewUrl(null);
    setIsSceneVisualizing(false);
  }, [activeSectionId, projectIdentity]);

  // QNBS-v3: same section-scoped invalidation as scene visualization -- a proofread suggestion targets the section content it was generated from, so a section switch invalidates it exactly like a project switch does. Resets isProofreading too, mirroring the scene-visualization effect above, so an in-flight request never leaves the spinner stuck once its target is invalidated.
  useEffect(() => {
    proofreadTargetRef.current = { sectionId: resolvedActiveSectionId, projectIdentity };
    proofreadRequestRef.current += 1;
    setProofreadSuggestions([]);
    setIsProofread(false);
    setIsProofreading(false);
  }, [resolvedActiveSectionId, projectIdentity]);

  // QNBS-v3: logline is a project-level field, not section-scoped, so it only invalidates on project-incarnation change; loglineGeneratedForIdentityRef is untouched here since it must record the origin identity, not the live one. Resets isAiLoading too, mirroring the scene-visualization effect above, so an in-flight request never leaves the spinner stuck once its target is invalidated.
  useEffect(() => {
    if (prevLoglineIdentityRef.current === projectIdentity) return;
    prevLoglineIdentityRef.current = projectIdentity;
    loglineRequestRef.current += 1;
    setLoglineSuggestions([]);
    setIsLoglineModalOpen(false);
    setIsAiLoading(false);
  }, [projectIdentity]);

  const activeSectionStats = useMemo(() => {
    if (!activeSection) return { wordCount: 0, charCount: 0, readTime: 0 };
    const content = activeSection.content || '';
    const wordCount = countWords(content);
    const charCount = content.length;
    const readTime = Math.ceil(wordCount / 225); // Average reading speed 225 wpm
    return { wordCount, charCount, readTime };
  }, [activeSection]);

  const handleContentChange = useCallback(
    (id: string, content: string) => {
      dispatch(projectActions.updateManuscriptSection({ id, changes: { content } }));

      // Mention logic
      if (editorRef.current) {
        const cursor = editorRef.current.selectionStart;
        const mentionMatch = mentionBefore(content, cursor);

        if (mentionMatch) {
          const [_, symbol, query] = mentionMatch;
          const queryText = query ?? '';
          if (!queryText) {
            setMentions(withoutMentions);
            return;
          }
          const normalizedQuery = queryText.toLowerCase();

          const suggestions: Mention[] =
            symbol === '@'
              ? characters
                  .filter((c) => c.name.toLowerCase().startsWith(normalizedQuery))
                  .map((c) => ({ ...c, type: 'character' as const }))
              : worlds
                  .filter((w) => w.name.toLowerCase().startsWith(normalizedQuery))
                  .map((w) => ({ ...w, type: 'world' as const }));

          if (suggestions.length > 0) {
            setMentions(suggestions);
            const { top, left, height } = getCursorXY(editorRef.current, cursor);
            setMentionPosition({ top: top + height, left: left });
          } else {
            setMentions(withoutMentions);
          }
        } else {
          setMentions(withoutMentions);
        }
      }
    },
    [dispatch, characters, worlds],
  );

  const handleTitleChange = useCallback(
    (id: string, title: string) => {
      dispatch(projectActions.updateManuscriptSection({ id, changes: { title } }));
    },
    [dispatch],
  );

  const handleAddSection = useCallback(() => {
    dispatch(projectActions.addManuscriptSection({ title: t('manuscript.untitledSection') }));
  }, [dispatch, t]);

  const handleDeleteSection = useCallback(
    (id: string) => {
      if (manuscript.length <= 1) return; // Prevent deleting last section

      const index = manuscript.findIndex((s) => s.id === id);
      if (index === -1) return;
      const newActiveId = index > 0 ? manuscript[index - 1]?.id : manuscript[index + 1]?.id;
      if (!newActiveId) return;

      dispatch(projectActions.deleteManuscriptSection(id));
      if (activeSectionId === id) {
        setActiveSectionId(newActiveId);
      }
    },
    [dispatch, manuscript, activeSectionId],
  );

  const handleMentionSelect = (item: { id: string; name: string }) => {
    if (!activeSection || !editorRef.current) return;

    const cursor = editorRef.current.selectionStart;
    const { content } = activeSection;

    const textBeforeCursor = content.substring(0, cursor);
    const textAfterCursor = content.substring(cursor);

    const mentionMatch = mentionBefore(content, cursor);
    if (mentionMatch) {
      const startIndex = mentionMatch.index || 0;
      const newText =
        textBeforeCursor.substring(0, startIndex) +
        `${mentionMatch[1]}${item.name} ` +
        textAfterCursor;
      handleContentChange(activeSection.id, newText);
      // Set cursor position after the inserted mention
      setTimeout(() => {
        if (editorRef.current) {
          const newCursorPos = startIndex + 1 + item.name.length + 1;
          editorRef.current.focus();
          editorRef.current.setSelectionRange(newCursorPos, newCursorPos);
        }
      }, 0);
    }
    setMentions(withoutMentions);
  };

  const handleDragSort = useCallback(() => {
    if (draggedItem.current === null || dragOverItem.current === null) return;
    const newManuscript = [...manuscript];
    const removedItems = newManuscript.splice(draggedItem.current, 1);
    const reorderedItem = removedItems[0];
    if (!reorderedItem) return;
    newManuscript.splice(dragOverItem.current, 0, reorderedItem);
    dispatch(projectActions.setManuscript(newManuscript));
    draggedItem.current = null;
    dragOverItem.current = null;
    setDraggingIndex(null);
  }, [manuscript, dispatch]);

  const handleMoveSection = useCallback(
    (index: number, direction: 'up' | 'down') => {
      const newIndex = direction === 'up' ? index - 1 : index + 1;
      if (newIndex < 0 || newIndex >= manuscript.length) return;

      const newManuscript = [...manuscript];
      const currentSection = newManuscript[index];
      const targetSection = newManuscript[newIndex];
      if (!currentSection || !targetSection) return;
      [newManuscript[index], newManuscript[newIndex]] = [targetSection, currentSection]; // swap
      dispatch(projectActions.setManuscript(newManuscript));
    },
    [manuscript, dispatch],
  );

  const handleGenerateLoglines = async () => {
    const requestId = ++loglineRequestRef.current;
    // QNBS-v3: live store read (not the projectIdentity selector value) so this check doesn't depend on this component's own render/effect cycle having caught up yet.
    const capturedProjectIdentity = captureActiveProjectIdentity();
    setIsAiLoading(true);
    setLoglineSuggestions([]);
    setIsLoglineModalOpen(true);
    try {
      const result = await dispatch(generateLoglineSuggestionsThunk(language)).unwrap();
      if (
        loglineRequestRef.current !== requestId ||
        !identityUnchanged(capturedProjectIdentity, captureActiveProjectIdentity())
      )
        return;
      loglineGeneratedForIdentityRef.current = capturedProjectIdentity;
      setLoglineSuggestions(result || []);
    } catch (e: unknown) {
      if (loglineRequestRef.current !== requestId) return;
      if (isExpectedAiCancellationError(e)) return;
      let errorMessage = t('error.apiErrorDescription');
      if (typeof e === 'string') {
        errorMessage = e;
      } else if (e instanceof Error) {
        errorMessage = e.message;
      }
      toast.error(t('error.apiErrorTitle'), errorMessage);
      setIsLoglineModalOpen(false);
    } finally {
      if (loglineRequestRef.current === requestId) setIsAiLoading(false);
    }
  };

  const selectLogline = (logline: string) => {
    // QNBS-v3: reject a stale suggestion independently of the array already having been cleared by the invalidation effect above -- required even though the UI would normally not offer a cleared suggestion to select. Live-captured (not the projectIdentity selector value), matching useOutlineGenerator's apply().
    if (
      !identityUnchanged(loglineGeneratedForIdentityRef.current, captureActiveProjectIdentity())
    ) {
      setIsLoglineModalOpen(false);
      return;
    }
    dispatch(projectActions.updateLogline(logline));
    setIsLoglineModalOpen(false);
  };

  const handleProofread = async () => {
    if (!activeSection?.content) return;
    const requestId = ++proofreadRequestRef.current;
    const requestTarget = proofreadTargetRef.current;
    // QNBS-v3: live-captured in addition to requestTarget/requestId -- an effect isn't guaranteed to flush before this await resolves, so a ref/counter comparison alone can miss a same-tick project change.
    const capturedProjectIdentity = captureActiveProjectIdentity();
    setIsProofreading(true);
    setProofreadSuggestions([]);
    setIsProofread(false);

    const resultAction = await dispatch(
      proofreadTextThunk({ text: activeSection.content, lang: language }),
    );

    if (
      isProofreadResultStale(
        proofreadRequestRef,
        requestId,
        proofreadTargetRef,
        requestTarget,
        capturedProjectIdentity,
        setIsProofreading,
      )
    ) {
      return;
    }

    if (proofreadTextThunk.fulfilled.match(resultAction)) {
      proofreadGeneratedForRef.current = requestTarget;
      setProofreadSuggestions(placeSuggestions(activeSection.content, resultAction.payload));
      setIsProofread(true);
    } else if (!isExpectedAiCancellationError(resultAction.error)) {
      toast.error(t('error.apiErrorTitle'));
    }
    setIsProofreading(false);
  };

  const handleVisualizeScene = useCallback(async () => {
    if (!activeSection?.content?.trim() || !project) return;
    const requestId = ++sceneVisualizationRequestRef.current;
    const requestTarget = sceneVisualizationTargetRef.current;
    setIsSceneVisualizing(true);
    try {
      const result = await dispatch(
        generateSceneImageThunk({
          sectionId: activeSection.id,
          sectionTitle: activeSection.title,
          sectionContent: activeSection.content,
          projectTitle: project.title,
          lang: language,
        }),
      ).unwrap();
      // QNBS-v3: only the newest request may publish preview, toast, or loading completion.
      if (
        sceneVisualizationRequestRef.current !== requestId ||
        sceneVisualizationTargetRef.current !== requestTarget
      )
        return;
      setSceneImagePreviewUrl(result.dataUrl);
      toast.success(t('manuscript.visualize.successTitle'), t('manuscript.visualize.successBody'));
    } catch (error) {
      // QNBS-v3: [Grund: stale scene result is expected after a project switch / Impact: suppress false error toasts / Kreativer Mehrwert: keep authoring feedback actionable]
      if (
        sceneVisualizationRequestRef.current !== requestId ||
        sceneVisualizationTargetRef.current !== requestTarget
      )
        return;
      if (isExpectedAiCancellationError(error) && !isStaleProjectOperationError(error)) return;
      if (!isStaleProjectOperationError(error)) {
        toast.error(t('error.apiErrorTitle'));
      } else {
        // QNBS-v3: [Grund: stale request ordering / Impact: do not erase a newer preview / Kreativer Mehrwert: keep current-project feedback visible]
        setSceneImagePreviewUrl(null);
      }
    } finally {
      if (
        sceneVisualizationRequestRef.current === requestId &&
        sceneVisualizationTargetRef.current === requestTarget
      )
        setIsSceneVisualizing(false);
    }
  }, [activeSection, dispatch, language, project, t, toast]);

  const dismissProofreadSuggestion = (index: number) =>
    setProofreadSuggestions((prev) => prev.filter((_, i) => i !== index));

  const applyProofreadSuggestion = (index: number) => {
    if (!activeSection) return;
    // QNBS-v3: reject a stale suggestion independently of the array already having been cleared by the invalidation effect above -- a suggestion targets the section content it was generated from, so a section or project-incarnation change must never mutate a different section/project. Compares against the RESOLVED section id (not the raw stored activeSectionId), and live-captures identity, matching useOutlineGenerator's apply().
    if (
      proofreadGeneratedForRef.current.sectionId !== resolvedActiveSectionId ||
      !identityUnchanged(
        proofreadGeneratedForRef.current.projectIdentity,
        captureActiveProjectIdentity(),
      )
    ) {
      return;
    }
    const suggestion = proofreadSuggestions[index];
    if (!suggestion) return;
    const { content } = activeSection;
    const at = placeOfSuggestion(content, suggestion);
    if (at < 0) {
      toast.info(t('manuscript.ai.changedMeanwhile'));
    } else {
      const after = content.slice(at + suggestion.original.length);
      handleContentChange(activeSection.id, content.slice(0, at) + suggestion.suggestion + after);
      const moved = suggestion.suggestion.length - suggestion.original.length;
      setProofreadSuggestions((prev) =>
        prev.map((other) => (other.at > at ? { ...other, at: other.at + moved } : other)),
      );
    }
    dismissProofreadSuggestion(index);
  };

  return {
    t,
    language,
    onNavigate,
    project,
    manuscript,
    characters,
    worlds,
    dispatch,
    activeSectionId,
    setActiveSectionId,
    activeSection,
    activeSectionStats,
    handleContentChange,
    handleTitleChange,
    handleAddSection,
    handleDeleteSection,
    isLoglineModalOpen,
    setIsLoglineModalOpen,
    loglineSuggestions,
    isAiLoading,
    handleGenerateLoglines,
    selectLogline,
    // Drag & Drop
    draggedItem,
    dragOverItem,
    handleDragSort,
    handleMoveSection,
    draggingIndex,
    setDraggingIndex,
    // Mentions
    mentions,
    mentionPosition,
    handleMentionSelect,
    editorRef,
    detailsTab,
    setDetailsTab,
    // Proofreading
    isProofreading,
    handleProofread,
    proofreadSuggestions,
    isProofread,
    applyProofreadSuggestion,
    dismissProofreadSuggestion,
    // Scene visualization (Gemini image)
    isSceneVisualizing,
    handleVisualizeScene,
    sceneImagePreviewUrl,
  };
};

export type UseManuscriptViewReturnType = ReturnType<typeof useManuscriptView>;

import { type FC, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import { getWritingPlace, noteWritingPlace, type WritingPlace } from '../../services/writingPlace';
import type { StorySection } from '../../types';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { topOfPlace } from './SceneStrip';

/** A place this close to the edge still counts as visible. */
const MARGIN = 40;

function isOutOfSight(
  field: HTMLTextAreaElement,
  mirror: HTMLElement | null,
  offset: number,
): boolean {
  const top = topOfPlace(mirror, field.value, offset);
  if (top === null) return false;
  const distance = top - field.scrollTop;
  return distance < -MARGIN || distance > field.clientHeight + MARGIN;
}

function putCursor(field: HTMLTextAreaElement, mirror: HTMLElement | null, place: number): void {
  const offset = Math.min(place, field.value.length);
  const top = topOfPlace(mirror, field.value, offset);
  field.focus({ preventScroll: true });
  field.setSelectionRange(offset, offset);
  if (top !== null) field.scrollTop = Math.max(0, top - field.clientHeight / 3);
}

function showPlace(
  projectId: string,
  field: HTMLTextAreaElement | null,
  mirror: HTMLElement | null,
): void {
  const place = getWritingPlace(projectId);
  if (place && field) putCursor(field, mirror, place.offset);
}

/** The last place, unless its chapter was deleted. */
function knownPlace(projectId: string, sections: readonly StorySection[]): WritingPlace | null {
  const place = getWritingPlace(projectId);
  return place && sections.some(({ id }) => id === place.sectionId) ? place : null;
}

interface BackToWritingPlaceProps {
  /** The text the visible layer shows at the moment; it follows the field a moment later. */
  shownContent: string;
  mirrorRef: RefObject<HTMLDivElement | null>;
}

/** Remembers the place on every input, and tells whether it is out of sight. */
function useIsAway(mirrorRef: RefObject<HTMLDivElement | null>) {
  const { project, activeSection, editorRef } = useManuscriptViewContext();
  const { id: projectId = 'default', manuscript } = project;
  const sectionId = activeSection?.id;
  const [isAway, setIsAway] = useState(false);

  useEffect(() => {
    const field = editorRef.current;
    if (!field || !sectionId) return;
    const check = () => {
      const place = knownPlace(projectId, manuscript);
      const isElsewhere = place !== null && place.sectionId !== sectionId;
      setIsAway(
        isElsewhere || (place !== null && isOutOfSight(field, mirrorRef.current, place.offset)),
      );
    };
    // Looks only after typing or scrolling has paused, so that it costs nothing on a key.
    let timer = setTimeout(check, 200);
    const checkLater = () => {
      clearTimeout(timer);
      timer = setTimeout(check, 200);
    };
    const remember = () => noteWritingPlace(projectId, { sectionId, offset: field.selectionStart });
    field.addEventListener('input', remember);
    field.addEventListener('scroll', checkLater, { passive: true });
    return () => {
      clearTimeout(timer);
      field.removeEventListener('input', remember);
      field.removeEventListener('scroll', checkLater);
    };
  }, [projectId, manuscript, sectionId, editorRef, mirrorRef]);

  return [isAway, setIsAway] as const;
}

/** The way back to the place, also into another chapter. */
function useWayBack({ shownContent, mirrorRef }: BackToWritingPlaceProps) {
  const { project, activeSection, setActiveSectionId, editorRef } = useManuscriptViewContext();
  const { id: projectId = 'default', manuscript } = project;
  const sectionId = activeSection?.id;
  const [isAway, setIsAway] = useIsAway(mirrorRef);
  const goingTo = useRef<string | null>(null);

  const arrive = useCallback(() => {
    goingTo.current = null;
    showPlace(projectId, editorRef.current, mirrorRef.current);
    setIsAway(false);
  }, [projectId, editorRef, mirrorRef, setIsAway]);

  const goThere = () => {
    const place = knownPlace(projectId, manuscript);
    if (!place) return;
    if (place.sectionId === sectionId) {
      arrive();
      return;
    }
    goingTo.current = place.sectionId;
    setActiveSectionId(place.sectionId);
  };

  // After a change of chapter the way continues once the new text is visible; the editor has scrolled to the top by then.
  const isShown = shownContent === activeSection?.content;
  useEffect(() => {
    // Whoever opens another chapter on the way has changed their mind.
    if (goingTo.current !== sectionId) goingTo.current = null;
    if (goingTo.current === null || !isShown) return;
    const frame = requestAnimationFrame(arrive);
    return () => cancelAnimationFrame(frame);
  }, [isShown, sectionId, arrive]);

  return { isAway, goThere };
}

/** Remembers where the writer last changed the text, and leads back there while that place is out of sight. */
export const BackToWritingPlace: FC<BackToWritingPlaceProps> = (props) => {
  const { t } = useManuscriptViewContext();
  const { isAway, goThere } = useWayBack(props);
  if (!isAway) return null;
  return (
    <Button
      variant="secondary"
      size="sm"
      data-testid="back-to-writing-place"
      className="!min-h-touch flex-shrink-0"
      onClick={goThere}
    >
      <Icon name="chevron-left" size="sm" className="me-2 rtl:-scale-x-100" aria-hidden />
      {t('manuscript.backToWritingPlace')}
    </Button>
  );
};

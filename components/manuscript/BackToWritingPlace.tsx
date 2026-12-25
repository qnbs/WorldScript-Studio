import { type FC, type RefObject, useEffect, useRef, useState } from 'react';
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

/** Remembers where the writer last changed the text, and leads back there while that place is out of sight. */
export const BackToWritingPlace: FC<BackToWritingPlaceProps> = ({ shownContent, mirrorRef }) => {
  const { t, project, activeSection, setActiveSectionId, editorRef } = useManuscriptViewContext();
  const { id: projectId = 'default', manuscript } = project;
  const sectionId = activeSection?.id;
  const [isAway, setIsAway] = useState(false);
  const isGoing = useRef(false);

  useEffect(() => {
    const field = editorRef.current;
    if (!field || !sectionId) return;
    const check = () => {
      const place = knownPlace(projectId, manuscript);
      const isHere = place?.sectionId === sectionId;
      setIsAway(
        place !== null && (!isHere || isOutOfSight(field, mirrorRef.current, place.offset)),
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

  const goThere = (place: WritingPlace) => {
    if (place.sectionId !== sectionId) {
      isGoing.current = true;
      setActiveSectionId(place.sectionId);
    } else if (editorRef.current) {
      putCursor(editorRef.current, mirrorRef.current, place.offset);
      setIsAway(false);
    }
  };

  // After a change of chapter the way continues once the new text is visible; the editor has scrolled to the top by then.
  const isShown = shownContent === activeSection?.content;
  useEffect(() => {
    if (!isGoing.current || !isShown) return;
    const place = getWritingPlace(projectId);
    if (place?.sectionId !== sectionId) return;
    const frame = requestAnimationFrame(() => {
      isGoing.current = false;
      if (place && editorRef.current) putCursor(editorRef.current, mirrorRef.current, place.offset);
      setIsAway(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [isShown, projectId, sectionId, editorRef, mirrorRef]);

  if (!isAway) return null;
  return (
    <Button
      variant="secondary"
      size="sm"
      data-testid="back-to-writing-place"
      className="!min-h-touch flex-shrink-0"
      onClick={() => {
        const place = knownPlace(projectId, manuscript);
        if (place) goThere(place);
      }}
    >
      <Icon name="chevron-left" size="sm" className="me-2 rtl:-scale-x-100" aria-hidden />
      {t('manuscript.backToWritingPlace')}
    </Button>
  );
};

import type { FC, RefObject } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import { type Scene, sceneAt, splitScenes } from './scenes';

/** The place of the cursor in the writing field. */
function useCursorPlace(fieldRef: RefObject<HTMLTextAreaElement | null>): number {
  const [place, setPlace] = useState(0);
  useEffect(() => {
    const update = () => {
      const field = fieldRef.current;
      if (field && document.activeElement === field) setPlace(field.selectionStart);
    };
    // Firefox reports a moved cursor in a field on the field itself, the others on the document.
    document.addEventListener('selectionchange', update);
    return () => document.removeEventListener('selectionchange', update);
  }, [fieldRef]);
  return place;
}

/** How far down a place in the text is, in the visible text layer, which has one block for each line of the chapter. */
export function topOfPlace(
  mirror: HTMLElement | null,
  text: string,
  offset: number,
): number | null {
  const before = text.slice(0, offset);
  const lineStart = before.lastIndexOf('\n') + 1;
  const block = mirror?.children[before.split('\n').length - 1];
  if (!(block instanceof HTMLElement)) return null;
  const lineEnd = text.indexOf('\n', offset);
  const length = (lineEnd < 0 ? text.length : lineEnd) - lineStart;
  // A long paragraph can be taller than the window, so the place inside it counts as well.
  const share = length > 0 ? (offset - lineStart) / length : 0;
  return block.offsetTop + block.offsetHeight * share;
}

/** The scene to mark: the one with the cursor, or, once that is scrolled out of sight, the one in the middle of the window. */
function sceneInSight(
  field: HTMLTextAreaElement,
  mirror: HTMLElement,
  firstLines: readonly number[],
  written: number,
): number {
  const topOf = (index: number): number => {
    const block = mirror.children[firstLines[index] ?? -1];
    return block instanceof HTMLElement ? block.offsetTop : Number.POSITIVE_INFINITY;
  };
  const { scrollTop, clientHeight } = field;
  const isInSight = topOf(written) < scrollTop + clientHeight && topOf(written + 1) > scrollTop;
  if (isInSight) return written;
  const middle = scrollTop + clientHeight / 2;
  return Math.max(
    0,
    firstLines.findLastIndex((_, index) => topOf(index) <= middle),
  );
}

/** Which scene the strip marks; follows the cursor and the scroll bar. */
function useCurrentScene(
  text: string,
  scenes: readonly Scene[],
  fieldRef: RefObject<HTMLTextAreaElement | null>,
  mirrorRef: RefObject<HTMLDivElement | null>,
): number {
  const written = sceneAt(scenes, useCursorPlace(fieldRef));
  const [current, setCurrent] = useState(written);
  const firstLines = useMemo(() => {
    let line = 0;
    return scenes.map(({ start }, index) => {
      line += text.slice(scenes[index - 1]?.start ?? 0, start).split('\n').length - 1;
      return line;
    });
  }, [text, scenes]);

  useEffect(() => {
    setCurrent(written);
    const field = fieldRef.current;
    if (!field || firstLines.length < 2) return;
    let frame = 0;
    const look = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (mirrorRef.current) {
          setCurrent(sceneInSight(field, mirrorRef.current, firstLines, written));
        }
      });
    };
    look();
    field.addEventListener('scroll', look, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      field.removeEventListener('scroll', look);
    };
  }, [written, firstLines, fieldRef, mirrorRef]);
  return current;
}

interface SceneStripProps {
  content: string;
  /** The visible text layer; it has one block per line of the chapter. */
  mirrorRef: RefObject<HTMLDivElement | null>;
}

/** Shows where you are in a chapter with several scenes; a click goes to that scene. */
export const SceneStrip: FC<SceneStripProps> = ({ content, mirrorRef }) => {
  const { t, editorRef } = useManuscriptViewContext();
  // A field counts every line break as one character, also in text that came with Windows line breaks.
  const text = useMemo(() => content.replace(/\r\n?/g, '\n'), [content]);
  const scenes = useMemo(() => splitScenes(text), [text]);
  const current = useCurrentScene(text, scenes, editorRef, mirrorRef);
  if (scenes.length < 2) return null;

  const goTo = (index: number) => {
    const field = editorRef.current;
    // QNBS-v3: the strip follows a moment behind while typing, so the place comes from the text in the field.
    const scene = field && splitScenes(field.value)[index];
    if (!scene) return;
    const top = topOfPlace(mirrorRef.current, field.value, scene.start);
    field.focus({ preventScroll: true });
    field.setSelectionRange(scene.start, scene.start);
    if (top !== null) field.scrollTop = Math.max(0, top - 24);
  };

  return (
    <nav
      aria-label={t('manuscript.scenes.label')}
      className="absolute top-3 bottom-16 end-5 z-10 hidden w-6 flex-col any-pointer-coarse:end-0 any-pointer-coarse:w-11 md:flex"
    >
      {scenes.map((scene, index) => {
        const name = t('manuscript.scenes.item', {
          number: String(index + 1),
          total: String(scenes.length),
        });
        const isCurrent = index === current;
        return (
          <button
            key={scene.start}
            type="button"
            onClick={() => goTo(index)}
            aria-current={isCurrent ? 'location' : undefined}
            aria-label={`${name}: ${scene.opening}`}
            style={{ flexGrow: scene.words }}
            className="group relative min-h-0 w-full basis-6 py-0.5 focus-visible:outline-none"
          >
            <span
              className={`ms-auto block h-full w-2 rounded-full any-pointer-coarse:me-2 transition-[width] group-hover:w-3 group-focus-visible:w-3 group-focus-visible:ring-2 group-focus-visible:ring-[var(--sc-ring-focus)] ${
                isCurrent ? 'bg-[var(--sc-accent)]' : 'bg-[var(--sc-border-strong)]'
              }`}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute end-full top-1/2 me-2 hidden w-48 -translate-y-1/2 rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] px-3 py-2 text-start text-xs text-[var(--sc-text-secondary)] shadow-sc-lg group-hover:block group-focus-visible:block"
            >
              <strong className="block text-sm text-[var(--sc-text-primary)]">{name}</strong>
              {scene.opening}
            </span>
          </button>
        );
      })}
    </nav>
  );
};

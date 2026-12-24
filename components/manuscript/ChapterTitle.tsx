import type { FC, KeyboardEvent } from 'react';
import { useLayoutEffect, useRef } from 'react';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import type { StorySection } from '../../types';
import { DebouncedTextarea } from '../ui/DebouncedTextarea';

// QNBS-v3: the web view of the Linux app does not know `field-sizing` yet, so there the height follows the text by hand.
function fitHeight(field: HTMLTextAreaElement | null): void {
  if (!field || CSS.supports?.('field-sizing', 'content')) return;
  field.style.height = 'auto';
  field.style.height = `${field.scrollHeight}px`;
}

/** The chapter title above the text. It wraps instead of being cut off, but stays one line of text. */
export const ChapterTitle: FC<{ section: StorySection }> = ({ section }) => {
  const { t, handleTitleChange, editorRef } = useManuscriptViewContext();
  const fieldRef = useRef<HTMLTextAreaElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the title is what changes the height.
  useLayoutEffect(() => fitHeight(fieldRef.current), [section.title]);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    editorRef.current?.focus();
  };

  return (
    <DebouncedTextarea
      ref={fieldRef}
      variant="overlay"
      rows={1}
      value={section.title}
      onDebouncedChange={(title) => handleTitleChange(section.id, title.replace(/\s*\n\s*/g, ' '))}
      onInput={(event) => fitHeight(event.currentTarget)}
      onKeyDown={handleKeyDown}
      aria-label={t('manuscript.titlePlaceholder')}
      placeholder={t('manuscript.titlePlaceholder')}
      style={{ fontSize: undefined, lineHeight: 1.25 }}
      className="field-sizing-content !min-h-0 resize-none overflow-hidden break-words hyphens-auto !rounded-sc-md !border-0 bg-transparent !text-2xl font-bold text-[var(--sc-text-primary)] sm:!text-3xl"
    />
  );
};

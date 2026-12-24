import type { FC, KeyboardEvent } from 'react';
import { useRef } from 'react';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import type { StorySection } from '../../types';
import { DebouncedTextarea } from '../ui/DebouncedTextarea';
import { DictationButton } from '../ui/DictationButton';

const inOneLine = (title: string) => title.replace(/\s*\n\s*/g, ' ');

/** The chapter title above the text. It wraps instead of being cut off, but stays one line of text. */
export const ChapterTitle: FC<{ section: StorySection }> = ({ section }) => {
  const { t, handleTitleChange, editorRef } = useManuscriptViewContext();
  const fieldRef = useRef<HTMLTextAreaElement>(null);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    editorRef.current?.focus();
  };

  return (
    <div className="relative">
      <DebouncedTextarea
        ref={fieldRef}
        variant="overlay"
        rows={1}
        fitContent
        format={inOneLine}
        value={section.title}
        onDebouncedChange={(title) => handleTitleChange(section.id, title)}
        onKeyDown={handleKeyDown}
        aria-label={t('manuscript.titlePlaceholder')}
        placeholder={t('manuscript.titlePlaceholder')}
        style={{ fontSize: undefined, lineHeight: 1.25 }}
        className="!min-h-touch break-words hyphens-auto [hyphenate-limit-chars:14_5_5] !rounded-sc-md !border-0 bg-transparent py-3 pr-14 !text-2xl font-bold text-[var(--sc-text-primary)] sm:!text-3xl"
      />
      <DictationButton targetRef={fieldRef} />
    </div>
  );
};

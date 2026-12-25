import { useVirtualizer } from '@tanstack/react-virtual';
import type { FC } from 'react';
import React, { useCallback, useId, useRef, useState } from 'react';

const LARGE_MANUSCRIPT_THRESHOLD = 500;

import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import { countWords as countWordsOf } from '../../services/wordCount';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { ChapterMenu } from './ChapterMenu';

interface WrittenSection {
  id: string;
  title: string;
  content?: string;
}

// QNBS-v3: a section object is replaced when it changes, so its count can be kept with it; typing recounts one chapter, not the book.
const wordCounts = new WeakMap<WrittenSection, number>();

function countWords(section: WrittenSection): number {
  const known = wordCounts.get(section);
  if (known !== undefined) return known;
  const words = countWordsOf(section.content ?? '');
  wordCounts.set(section, words);
  return words;
}

const formatCount = (count: number) =>
  count.toLocaleString(document.documentElement.lang || undefined);

interface NavigatorItemProps {
  section: WrittenSection;
  index: number;
  isActive: boolean;
  isDragging: boolean;
  onSelect: (id: string) => void;
  t: (key: string, params?: Record<string, string>) => string;
}

const NavigatorItem: FC<NavigatorItemProps> = React.memo(
  ({ section, index, isActive, isDragging, onSelect, t }) => {
    const wordsId = useId();
    const words = countWords(section);
    // QNBS-v3: the row in StoryNavigator is the list item; a second <li> here broke the list for screen readers.
    return (
      <div
        className={`group relative rounded-md cursor-pointer py-2 pe-2.5 min-h-touch flex items-center gap-2 text-start transition-all duration-200 w-full ps-2.5 ${isActive ? 'bg-[var(--nav-background-active)] text-[var(--nav-text-active)]' : 'hover:bg-[var(--nav-background-hover)] text-[var(--sc-text-secondary)] hover:text-[var(--sc-text-primary)]'} ${isDragging ? 'opacity-60 scale-[1.02] shadow-sc-xl' : ''}`}
      >
        <span
          aria-hidden="true"
          className="w-6 flex-shrink-0 self-start pt-0.5 text-xs tabular-nums text-[var(--sc-text-muted)]"
        >
          {index + 1}
        </span>
        {/* QNBS-v3: only the title is the button, so its spoken name matches what it shows; before: stretches the click over the whole row. */}
        {/* biome-ignore lint/a11y/useSemanticElements: Firefox does not start dragging the row from a real <button>. */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onSelect(section.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelect(section.id);
            }
          }}
          aria-label={t('outline.selectSection', { title: section.title })}
          aria-describedby={wordsId}
          aria-current={isActive ? 'true' : undefined}
          className={`flex min-w-0 flex-grow items-center self-stretch text-sm before:absolute before:inset-0 before:rounded-md focus-visible:outline-none focus-visible:before:ring-2 focus-visible:before:ring-inset focus-visible:before:ring-[var(--sc-ring-focus)] ${isActive ? 'font-semibold' : ''}`}
        >
          <span className="min-w-0 break-words hyphens-auto">{section.title}</span>
        </div>
        {/* QNBS-v3: with a mouse the menu takes the place of the word count, so neither ever covers the title. */}
        <span className="flex flex-shrink-0 items-start self-start md:pointer-fine:relative md:pointer-fine:min-w-7 md:pointer-fine:justify-end">
          <span
            id={wordsId}
            className="pt-0.5 text-xs tabular-nums text-[var(--sc-text-muted)] transition-opacity md:pointer-fine:group-hover:opacity-0 md:pointer-fine:group-focus-within:opacity-0 md:pointer-fine:group-has-aria-expanded:opacity-0"
          >
            {formatCount(words)}
            <span className="sr-only"> {t('common.words')}</span>
          </span>
          <ChapterMenu
            chapter={section}
            index={index}
            words={words}
            t={t}
            className="relative z-10 -my-2 -me-2 ms-1 md:pointer-fine:absolute md:pointer-fine:-end-2.5 md:pointer-fine:-top-2 md:pointer-fine:m-0 md:pointer-fine:opacity-0 md:pointer-fine:transition-opacity md:pointer-fine:group-hover:opacity-100 md:pointer-fine:group-focus-within:opacity-100 md:pointer-fine:group-has-aria-expanded:opacity-100"
          />
        </span>
      </div>
    );
  },
);
NavigatorItem.displayName = 'NavigatorItem';

export const StoryNavigator: FC<{ onSectionSelect?: () => void }> = React.memo(
  ({ onSectionSelect }) => {
    const {
      t,
      manuscript,
      activeSectionId,
      setActiveSectionId,
      draggedItem,
      dragOverItem,
      handleDragSort,
      draggingIndex,
      setDraggingIndex,
      handleAddSection,
    } = useManuscriptViewContext();

    const handleSelect = useCallback(
      (id: string) => {
        setActiveSectionId(id);
        onSectionSelect?.();
      },
      [setActiveSectionId, onSectionSelect],
    );

    const handleDragStart = useCallback(
      (index: number) => {
        draggedItem.current = index;
        setDraggingIndex(index);
      },
      [setDraggingIndex, draggedItem],
    );

    const handleDragEnter = useCallback(
      (index: number) => {
        dragOverItem.current = index;
      },
      [dragOverItem],
    );

    const handleDragEnd = useCallback(() => {
      handleDragSort();
      setDraggingIndex(null);
    }, [handleDragSort, setDraggingIndex]);

    // QNBS-v3: Virtual scrolling via @tanstack/react-virtual — renders only visible items; critical for manuscripts with 100+ sections.
    const sections = Array.isArray(manuscript) ? manuscript : [];
    const scrollRef = useRef<HTMLUListElement>(null);
    const [isLargeNoticeVisible, setIsLargeNoticeVisible] = useState(true);
    const totalWords = sections.reduce((sum, section) => sum + countWords(section), 0);
    const isLargeManuscript = sections.length >= LARGE_MANUSCRIPT_THRESHOLD;
    const virtualizer = useVirtualizer({
      count: sections.length,
      getScrollElement: () => scrollRef.current,
      estimateSize: () => 40,
      overscan: 3,
    });

    return (
      <div className="flex flex-col h-full">
        {isLargeManuscript && isLargeNoticeVisible && (
          <div className="flex items-center gap-2 px-2 py-1.5 bg-[var(--sc-surface-raised)] border-b border-[var(--sc-border-subtle)] text-xs text-[var(--sc-text-muted)]">
            <span className="flex-1">
              {t('manuscript.navigator.largeManuscript', { count: String(sections.length) })}
            </span>
            <button
              type="button"
              onClick={() => setIsLargeNoticeVisible(false)}
              aria-label={t('manuscript.navigator.largeManuscriptDismiss')}
              className="shrink-0 hover:text-[var(--sc-text-primary)] transition-colors"
            >
              <Icon name="close" size="sm" aria-hidden="true" />
            </button>
          </div>
        )}
        <ul
          ref={scrollRef}
          className="flex-grow overflow-y-auto p-2 no-scrollbar list-none"
          style={{ position: 'relative' }}
        >
          <li
            style={{ height: virtualizer.getTotalSize(), position: 'relative' }}
            aria-hidden="true"
          />
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const section = sections[virtualRow.index];
            if (!section) return null;
            const index = virtualRow.index;
            return (
              // QNBS-v3: <li> is the real list item; NavigatorItem renders a fragment to avoid <li>-in-<li>.
              //          Drag handlers live here so the <ul> only has <li> children (axe list rule).
              <li
                key={section.id}
                draggable
                onDragStart={() => handleDragStart(index)}
                onDragEnter={() => handleDragEnter(index)}
                onDragEnd={handleDragEnd}
                onDragOver={(e) => e.preventDefault()}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  transform: `translateY(${virtualRow.start}px)`,
                }}
                data-index={index}
                ref={virtualizer.measureElement}
              >
                <NavigatorItem
                  section={section}
                  index={index}
                  isActive={activeSectionId === section.id}
                  isDragging={draggingIndex === index}
                  onSelect={handleSelect}
                  t={t}
                />
              </li>
            );
          })}
        </ul>
        <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-x-3 border-t border-[var(--sc-border-subtle)] px-2 py-1.5">
          <Button
            onClick={handleAddSection}
            variant="ghost"
            size="sm"
            className="!min-h-touch font-semibold"
          >
            <Icon name="plus" size="sm" className="me-2" aria-hidden />
            {t('manuscript.addSection')}
          </Button>
          <span className="px-2 text-xs tabular-nums text-[var(--sc-text-secondary)]">
            {formatCount(totalWords)} {t('common.words')}
          </span>
        </div>
      </div>
    );
  },
);
StoryNavigator.displayName = 'StoryNavigator';

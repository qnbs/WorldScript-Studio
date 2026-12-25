import { useVirtualizer } from '@tanstack/react-virtual';
import type { FC } from 'react';
import React, { useCallback, useId, useRef, useState } from 'react';

const LARGE_MANUSCRIPT_THRESHOLD = 500;

import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import { countWords as countWordsOf } from '../../services/wordCount';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';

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
  isFirst: boolean;
  isLast: boolean;
  canDelete: boolean;
  onSelect: (id: string) => void;
  onMoveUp: (index: number) => void;
  onMoveDown: (index: number) => void;
  onDelete: (id: string) => void;
  t: (key: string, params?: Record<string, string>) => string;
}

const NavigatorItem: FC<NavigatorItemProps> = React.memo(
  ({
    section,
    index,
    isActive,
    isDragging,
    isFirst,
    isLast,
    canDelete,
    onSelect,
    onMoveUp,
    onMoveDown,
    onDelete,
    t,
  }) => {
    const wordsId = useId();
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
        <span
          id={wordsId}
          className="self-start pt-0.5 text-xs tabular-nums text-[var(--sc-text-muted)]"
        >
          {formatCount(countWords(section))}
          <span className="sr-only"> {t('common.words')}</span>
        </span>
        {/* QNBS-v3: without a mouse only the open chapter shows these, so that titles and word counts have room; with one they appear on hover. */}
        <div
          className={`relative z-10 flex-shrink-0 items-center opacity-100 ${isActive ? 'flex' : 'hidden md:pointer-fine:flex'} transition-opacity md:pointer-fine:absolute md:pointer-fine:end-1 md:pointer-fine:top-1 md:pointer-fine:rounded-sc-md md:pointer-fine:bg-[var(--sc-surface-overlay)] md:pointer-fine:opacity-0 md:pointer-fine:group-hover:opacity-100 md:pointer-fine:group-focus-within:opacity-100`}
        >
          <button
            type="button"
            onClick={() => onMoveUp(index)}
            disabled={isFirst}
            className="p-2 md:p-1 rounded-md hover:bg-[var(--sc-surface-raised)] disabled:opacity-20 focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)]"
            title={t('common.moveUp')}
            aria-label={t('outline.moveUp', { title: section.title })}
          >
            <Icon name="chevron-up" size="sm" />
          </button>
          <button
            type="button"
            onClick={() => onMoveDown(index)}
            disabled={isLast}
            className="p-2 md:p-1 rounded-md hover:bg-[var(--sc-surface-raised)] disabled:opacity-20 focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)]"
            title={t('common.moveDown')}
            aria-label={t('outline.moveDown', { title: section.title })}
          >
            <Icon name="chevron-down" size="sm" />
          </button>
          {canDelete && (
            <button
              type="button"
              onClick={() => onDelete(section.id)}
              className="p-2 md:p-1 rounded-md hover:bg-[var(--sc-danger-bg)] text-[var(--sc-danger-fg)] focus-visible:ring-2 focus-visible:ring-[var(--sc-danger-fg)]"
              title={t('manuscript.deleteSection')}
              aria-label={t('manuscript.deleteSection')}
            >
              <Icon name="trash" size="sm" />
            </button>
          )}
          <div
            aria-hidden="true"
            className={`cursor-move p-1 ${isActive ? 'text-[var(--sc-accent)] group-hover:text-[var(--sc-text-primary)]' : 'text-[var(--sc-text-muted)] group-hover:text-[var(--sc-text-primary)]'}`}
          >
            <Icon name="grip-horizontal" size="sm" />
          </div>
        </div>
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
      handleMoveSection,
      draggingIndex,
      setDraggingIndex,
      handleAddSection,
      handleDeleteSection,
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

    const handleMoveUp = useCallback(
      (index: number) => {
        handleMoveSection(index, 'up');
      },
      [handleMoveSection],
    );

    const handleMoveDown = useCallback(
      (index: number) => {
        handleMoveSection(index, 'down');
      },
      [handleMoveSection],
    );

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
                  isFirst={index === 0}
                  isLast={index === sections.length - 1}
                  canDelete={sections.length > 1}
                  onSelect={handleSelect}
                  onMoveUp={handleMoveUp}
                  onMoveDown={handleMoveDown}
                  onDelete={handleDeleteSection}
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

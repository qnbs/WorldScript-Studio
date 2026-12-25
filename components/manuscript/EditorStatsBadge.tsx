import type { FC, ReactNode } from 'react';
import { useAppSelector } from '../../app/hooks';
import { useTranslation } from '../../hooks/useTranslation';

interface EditorStatsBadgeProps {
  wordCount: number;
  readTime: number;
  /** Shown next to the numbers. */
  children?: ReactNode;
}

/** Word count and reading time in a line below the text; each part follows its Settings → Advanced Editor toggle (#818). */
export const EditorStatsBadge: FC<EditorStatsBadgeProps> = ({ wordCount, readTime, children }) => {
  const { t, language } = useTranslation();
  const format = (value: number) => value.toLocaleString(language);
  const editor = useAppSelector((state) => state.settings.advancedEditor);
  const parts: string[] = [];
  if (editor?.wordCount ?? true) parts.push(`${format(wordCount)} ${t('common.words')}`);
  if (editor?.readingTime ?? true) {
    parts.push(t('manuscript.inspector.readTimeValue', { time: format(readTime) }));
  }
  if (parts.length === 0 && !children) return null;
  return (
    <div className="flex flex-shrink-0 flex-wrap items-center justify-center gap-x-4 border-t border-[var(--sc-border-subtle)] px-3 text-xs tabular-nums text-[var(--sc-text-secondary)] empty:hidden">
      {parts.length > 0 && <span className="py-2 md:py-2.5">{parts.join(' · ')}</span>}
      {children}
    </div>
  );
};

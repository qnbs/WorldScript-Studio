import type { FC } from 'react';
import { useAppSelector } from '../../app/hooks';
import { useTranslation } from '../../hooks/useTranslation';

interface EditorStatsBadgeProps {
  wordCount: number;
  readTime: number;
}

/** Word count and reading time in a line below the text; each part follows its Settings → Advanced Editor toggle (#818). */
export const EditorStatsBadge: FC<EditorStatsBadgeProps> = ({ wordCount, readTime }) => {
  const { t } = useTranslation();
  const editor = useAppSelector((state) => state.settings.advancedEditor);
  const parts: string[] = [];
  if (editor?.wordCount ?? true) parts.push(`${wordCount} ${t('common.words')}`);
  if (editor?.readingTime ?? true) {
    parts.push(t('manuscript.inspector.readTimeValue', { time: String(readTime) }));
  }
  if (parts.length === 0) return null;
  return (
    <div className="flex-shrink-0 border-t border-[var(--sc-border-subtle)] px-3 py-2 text-center text-xs tabular-nums text-[var(--sc-text-secondary)] md:py-2.5">
      {parts.join(' · ')}
    </div>
  );
};

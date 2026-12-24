import type { FC } from 'react';
import { useAppSelector } from '../../app/hooks';
import { useTranslation } from '../../hooks/useTranslation';

interface EditorStatsBadgeProps {
  wordCount: number;
  readTime: number;
}

/** Word count and reading-time badge; each part follows its Settings → Advanced Editor toggle (#818). */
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
    <div className="absolute bottom-20 start-6 rounded-full border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] px-3 py-1 text-xs tabular-nums text-[var(--sc-text-secondary)] pointer-events-none md:static md:flex-shrink-0 md:rounded-none md:border-x-0 md:border-b-0 md:bg-transparent md:py-2.5 md:text-center">
      {parts.join(' · ')}
    </div>
  );
};

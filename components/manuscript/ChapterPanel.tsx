import type { FC } from 'react';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import type { UseManuscriptLayoutReturn } from '../../hooks/useManuscriptLayout';
import { BinderPanel } from '../BinderPanel';
import { StoryNavigator } from './NavigatorPanel';

interface ChapterPanelProps {
  layout: UseManuscriptLayoutReturn;
  enableBinder: boolean;
  onSectionSelect?: () => void;
}

const TABS = [
  { id: 'chapters', labelKey: 'manuscript.navigator.title' },
  { id: 'binder', labelKey: 'manuscript.binder.tab' },
] as const;

/** Chapter list and research material, as a column beside the text or inside the tablet drawer. */
export const ChapterPanel: FC<ChapterPanelProps> = ({ layout, enableBinder, onSectionSelect }) => {
  const { t } = useManuscriptViewContext();
  const { leftNavTab, setLeftNavTab } = layout;
  const showsBinder = enableBinder && leftNavTab === 'binder';
  return (
    <div className="flex h-full flex-col bg-[var(--sc-surface-raised)]">
      {enableBinder ? (
        <div
          role="tablist"
          aria-label={t('manuscript.leftPanel.tabsAria')}
          className="flex flex-shrink-0 flex-wrap gap-x-1 border-b border-[var(--sc-border-subtle)] px-2"
        >
          {TABS.map(({ id, labelKey }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={leftNavTab === id}
              onClick={() => setLeftNavTab(id)}
              className={`-mb-px min-h-[3.25rem] border-b-2 px-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--sc-ring-focus)] ${
                leftNavTab === id
                  ? 'border-[var(--sc-accent)] font-semibold text-[var(--sc-text-primary)]'
                  : 'border-transparent text-[var(--sc-text-secondary)] hover:text-[var(--sc-text-primary)]'
              }`}
            >
              {t(labelKey)}
            </button>
          ))}
        </div>
      ) : (
        <h2 className="flex min-h-[3.25rem] flex-shrink-0 items-center border-b border-[var(--sc-border-subtle)] px-4 text-sm font-semibold text-[var(--sc-text-primary)]">
          {t('manuscript.navigator.title')}
        </h2>
      )}
      <div className="min-h-0 flex-grow overflow-y-auto">
        {showsBinder ? (
          <BinderPanel />
        ) : (
          <StoryNavigator {...(onSectionSelect ? { onSectionSelect } : {})} />
        )}
      </div>
    </div>
  );
};

import type { FC } from 'react';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import type { UseManuscriptLayoutReturn } from '../../hooks/useManuscriptLayout';
import { BinderPanel } from '../BinderPanel';
import { StoryNavigator } from './NavigatorPanel';
import { PanelTabs } from './PanelTabs';

interface ChapterPanelProps {
  layout: UseManuscriptLayoutReturn;
  enableBinder: boolean;
  onSectionSelect?: () => void;
}

/** Chapter list and research material, as a column beside the text or inside the tablet drawer. */
export const ChapterPanel: FC<ChapterPanelProps> = ({ layout, enableBinder, onSectionSelect }) => {
  const { t } = useManuscriptViewContext();
  const { leftNavTab, setLeftNavTab } = layout;
  const list = <StoryNavigator {...(onSectionSelect ? { onSectionSelect } : {})} />;
  if (!enableBinder) {
    return (
      <div className="flex h-full flex-col bg-[var(--sc-surface-raised)]">
        <h2 className="flex min-h-[3.25rem] flex-shrink-0 items-center border-b border-[var(--sc-border-subtle)] px-4 text-sm font-semibold text-[var(--sc-text-primary)]">
          {t('manuscript.navigator.title')}
        </h2>
        <div className="min-h-0 flex-grow overflow-y-auto">{list}</div>
      </div>
    );
  }
  return (
    <PanelTabs
      id="chapter-tabs"
      label={t('manuscript.leftPanel.tabsAria')}
      tabs={[
        { id: 'chapters', label: t('manuscript.navigator.title') },
        { id: 'binder', label: t('manuscript.binder.tab') },
      ]}
      current={leftNavTab}
      onChange={setLeftNavTab}
    >
      {leftNavTab === 'binder' ? <BinderPanel /> : list}
    </PanelTabs>
  );
};

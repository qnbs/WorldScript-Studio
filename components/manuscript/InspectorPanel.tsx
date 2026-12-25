import { memo } from 'react';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import type { UseManuscriptLayoutReturn } from '../../hooks/useManuscriptLayout';
import { AiHelpPanel } from './AiHelpPanel';
import { ChapterDetails } from './ChapterDetails';
import { PanelTabs } from './PanelTabs';
import { ProjectDetails } from './ProjectDetails';

const CONTENT = { chapter: ChapterDetails, ai: AiHelpPanel, project: ProjectDetails };

/** The details beside the text: the chapter, the help of an AI, and the book. */
export const InspectorPanel = memo<{
  layout: Pick<UseManuscriptLayoutReturn, 'detailsTab' | 'setDetailsTab'>;
}>(({ layout }) => {
  const { t } = useManuscriptViewContext();
  const { detailsTab, setDetailsTab } = layout;
  const Content = CONTENT[detailsTab];
  return (
    <PanelTabs
      id="details-tabs"
      label={t('manuscript.inspector.title')}
      tabs={[
        { id: 'chapter', label: t('manuscript.details.chapter') },
        { id: 'ai', label: t('manuscript.details.ai') },
        { id: 'project', label: t('manuscript.details.project') },
      ]}
      current={detailsTab}
      onChange={setDetailsTab}
    >
      <Content />
    </PanelTabs>
  );
});
InspectorPanel.displayName = 'InspectorPanel';

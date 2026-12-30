// QNBS-v3: Extracted from WriterView.tsx; renderToolInputs moved to ToolInputs.tsx to stay ≤350 lines
import type { FC } from 'react';
import React from 'react';
import { ICONS } from '../../constants';
import { useWriterViewContext } from '../../contexts/WriterViewContext';
import type { WriterTool } from '../../features/writer/writerSlice';
import { writerActions } from '../../features/writer/writerSlice';
import { useAiUsage } from '../../hooks/useAiUsage';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../ui/Button';
import { Card, CardContent, CardHeader } from '../ui/Card';
import { CustomIcon, Icon } from '../ui/Icon';
import { Select } from '../ui/Select';
import { GrammarCheckPanel } from './GrammarCheckPanel';
import { ToolInputs } from './ToolInputs';

const PRESET_TONES = [
  'More Cinematic',
  'More Suspenseful',
  'More Humorous',
  'More Formal',
  'More Poetic',
] as const;

interface WriterToolDescriptor {
  id: WriterTool;
  title: string;
  icon: React.ReactNode;
}

function buildWriterTools(t: (key: string) => string): WriterToolDescriptor[] {
  return [
    { id: 'continue', title: t('writer.studio.tools.continue.title'), icon: ICONS.CONTINUE },
    { id: 'improve', title: t('writer.studio.tools.improve.title'), icon: ICONS.IMPROVE },
    { id: 'changeTone', title: t('writer.studio.tools.changeTone.title'), icon: ICONS.CHANGE_TONE },
    { id: 'dialogue', title: t('writer.studio.tools.dialogue.title'), icon: ICONS.DIALOGUE },
    { id: 'brainstorm', title: t('writer.studio.tools.brainstorm.title'), icon: ICONS.BRAINSTORM },
    { id: 'synopsis', title: t('writer.studio.tools.synopsis.title'), icon: ICONS.NEWSPAPER },
    { id: 'grammarCheck', title: t('writer.studio.tools.grammarCheck.title'), icon: ICONS.CHECK },
    { id: 'critic', title: t('writer.studio.tools.critic.title'), icon: ICONS.CRITIC },
    { id: 'plotholes', title: t('writer.studio.tools.plotholes.title'), icon: ICONS.TARGET },
    { id: 'consistency', title: t('writer.studio.tools.consistency.title'), icon: ICONS.WORLD },
    { id: 'imagePrompt', title: t('writer.studio.tools.imagePrompt.title'), icon: ICONS.PHOTO },
  ];
}

const ToolButtons: FC<{
  tools: WriterToolDescriptor[];
  activeTool: WriterTool;
  onSelect: (tool: WriterTool) => void;
}> = ({ tools, activeTool, onSelect }) => {
  const { t } = useTranslation();
  return (
    // biome-ignore lint/a11y/useSemanticElements: role="group" on a div is appropriate for a toolbar of tool-select buttons; fieldset requires a legend child and the grid layout makes that impractical.
    <div
      className="grid grid-cols-2 min-[400px]:grid-cols-3 md:grid-cols-[repeat(auto-fit,minmax(4.75rem,1fr))] gap-2 md:gap-1.5 flex-shrink-0"
      role="group"
      aria-label={t('writer.tools.selectLabel')}
    >
      {tools.map((tool) => (
        <button
          type="button"
          key={tool.id}
          title={tool.title}
          onClick={() => onSelect(tool.id)}
          className={`flex flex-col items-center justify-center p-2 md:px-1 md:py-1.5 rounded-lg transition-colors duration-200 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)] touch-manipulation min-h-touch min-w-touch ${
            activeTool === tool.id
              ? 'bg-[var(--sc-accent)] text-[var(--sc-text-on-accent)] shadow-md'
              : 'bg-[var(--glass-bg)] text-[var(--sc-text-secondary)] hover:bg-[var(--glass-bg-hover)] border border-[var(--sc-border-subtle)]'
          }`}
          aria-label={tool.title}
          aria-pressed={activeTool === tool.id}
        >
          <CustomIcon className="w-5 h-5 mb-1 shrink-0" aria-hidden="true">
            {tool.icon}
          </CustomIcon>
          <span className="text-[11px] text-center leading-tight break-words hyphens-auto w-full">
            {tool.title}
          </span>
        </button>
      ))}
    </div>
  );
};

const ToolHeading: FC<{ tool: WriterToolDescriptor | undefined }> = ({ tool }) => (
  <h3 className="text-base font-bold text-[var(--sc-text-primary)] flex items-center gap-2">
    <CustomIcon className="w-5 h-5 shrink-0" aria-hidden="true">
      {tool?.icon}
    </CustomIcon>
    {tool?.title}
  </h3>
);

const ToolsPanel: FC = React.memo(() => {
  const { t } = useTranslation();
  const { writerState, dispatch, isGenerateDisabled, handleGenerate } = useWriterViewContext();
  const { activeTool, tone, style, isLoading } = writerState;
  // QNBS-v3: PR4 — AI transparency: expandable RAG context inspector + last-request token usage,
  // scoped to the 'writer' surface so the badge never shows another surface's completion.
  const [showContext, setShowContext] = React.useState(false);
  const aiUsage = useAiUsage('writer');

  const isCustomTone = Boolean(tone && !(PRESET_TONES as readonly string[]).includes(tone));

  const handleToneSelect = (val: string) => {
    if (val === 'Custom') {
      if (!isCustomTone) dispatch(writerActions.setTone(''));
    } else {
      dispatch(writerActions.setTone(val));
    }
  };

  const tools = buildWriterTools(t);
  const activeToolInfo = tools.find((tool) => tool.id === activeTool);

  return (
    <div className="md:h-full flex flex-col max-md:flex-1 max-md:min-h-0">
      {/* QNBS-v3 (#1459): mobile grows inside <main> scroll instead of clipping Generate/Grammar below overflow-hidden; desktop keeps full-height split pane. */}
      <Card className="md:h-full flex flex-col max-md:flex-1 max-md:min-h-0 border-0 sm:border">
        <CardHeader className="p-3 sm:p-4 space-y-2">
          <h2 className="hidden md:block text-xl font-semibold text-[var(--sc-text-primary)]">
            {t('writer.studio.tools.title')}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* QNBS-v3 (#1459): keep 44px touch targets on narrow mobile without inflating the compact desktop header and pushing GrammarCheckPanel off-card. */}
            <label className="inline-flex items-center gap-1.5 max-md:gap-2 max-md:min-h-touch max-md:py-1 text-[var(--sc-text-secondary)] cursor-pointer touch-manipulation">
              <input
                type="checkbox"
                checked={writerState.useRagContext}
                onChange={(e) => dispatch(writerActions.setUseRagContext(e.target.checked))}
                className="w-4 h-4 md:w-auto md:h-auto rounded border-[var(--sc-border-subtle)]"
              />
              {t('writer.studio.rag.useContext')}
            </label>
            {writerState.lastRagChunkCount > 0 && (
              <button
                type="button"
                onClick={() => setShowContext((v) => !v)}
                aria-expanded={showContext}
                className="max-md:min-h-touch px-2.5 py-1 md:px-2 md:py-0.5 rounded-full bg-[var(--sc-accent-subtle)] text-[var(--sc-text-primary)] border border-[var(--sc-border-subtle)] hover:bg-[var(--sc-surface-overlay)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)] touch-manipulation"
                title={t('writer.studio.rag.chunksHint')}
              >
                {t('writer.studio.rag.chunksBadge', {
                  count: String(writerState.lastRagChunkCount),
                })}
              </button>
            )}
            {aiUsage && aiUsage.totalTokens > 0 && (
              <span
                className="px-2 py-0.5 rounded-full bg-[var(--sc-surface-overlay)] text-[var(--sc-text-secondary)] border border-[var(--sc-border-subtle)] tabular-nums"
                title={t('writer.studio.tokens.hint')}
              >
                {/* QNBS-v3 (CodeAnt): pass the numeric count so t() applies locale number formatting. */}
                {t('writer.studio.tokens.badge', { count: aiUsage.totalTokens })}
              </span>
            )}
          </div>
          {showContext && writerState.lastRagChunks.length > 0 && (
            <ul
              aria-label={t('writer.studio.rag.inspectorLabel')}
              className="mt-1 space-y-1.5 max-h-48 overflow-y-auto"
            >
              {writerState.lastRagChunks.map((c) => (
                <li
                  key={`${c.sectionId}-${c.chunkIndex}`}
                  className="rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] p-2"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[10px] uppercase tracking-wide text-[var(--sc-text-muted)] truncate">
                      {c.sectionId}
                    </span>
                    <span className="text-[10px] text-[var(--sc-text-muted)] tabular-nums shrink-0">
                      {t('writer.studio.rag.chunkScore', { score: c.score.toFixed(2) })}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--sc-text-secondary)] line-clamp-3">
                    {c.snippet}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardHeader>
        {/* QNBS-v3 (#1459): the whole column scrolls on desktop; a scroller around the options alone was squeezed to about 37 px at 1280×720. */}
        <CardContent className="flex flex-col space-y-4 flex-grow min-h-0 md:overflow-y-auto md:scroll-pb-24 p-3 sm:p-4">
          <ToolButtons
            tools={tools}
            activeTool={activeTool}
            onSelect={(tool) => dispatch(writerActions.setActiveTool(tool))}
          />

          <div
            data-testid="writer-tool-options"
            className="flex-shrink-0 p-3 sm:p-4 bg-[var(--sc-surface-base)] rounded-lg border border-[var(--sc-border-subtle)] space-y-4"
          >
            <ToolHeading tool={activeToolInfo} />
            <div className="space-y-4">
              <ToolInputs
                activeTool={activeTool}
                tone={tone}
                isCustomTone={isCustomTone}
                onToneSelect={handleToneSelect}
              />
            </div>

            {(activeTool === 'continue' || activeTool === 'improve') && (
              <div className="pt-4 border-t border-[var(--sc-border-subtle)]">
                <h3 className="text-sm font-semibold text-[var(--sc-text-primary)] mb-2">
                  {t('writer.studio.controls.title')}
                </h3>
                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <label
                      htmlFor="style"
                      className="text-xs font-medium text-[var(--sc-text-muted)] mb-1 block"
                    >
                      {t('writer.studio.controls.style')}
                    </label>
                    <Select
                      id="style"
                      value={style}
                      onChange={(v) => dispatch(writerActions.setStyle(v))}
                      placeholder={t('writer.studio.controls.default')}
                      options={[
                        { value: 'Cinematic', label: t('writer.studio.controls.styles.cinematic') },
                        { value: 'Concise', label: t('writer.studio.controls.styles.concise') },
                        {
                          value: 'Descriptive',
                          label: t('writer.studio.controls.styles.descriptive'),
                        },
                        {
                          value: 'Minimalist',
                          label: t('writer.studio.controls.styles.minimalist'),
                        },
                      ]}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div
            data-testid="writer-generate-bar"
            className="flex-shrink-0 py-2 md:sticky md:-bottom-4 md:pb-4 bg-[var(--sc-surface-raised)]"
          >
            {isLoading ? (
              <Button
                onClick={handleGenerate}
                variant="danger"
                className="w-full min-h-touch py-3 text-base shadow-lg animate-pulse motion-reduce:animate-none touch-manipulation"
              >
                {/* QNBS-v3: button text labels the decorative stop glyph. */}
                <CustomIcon className="w-5 h-5 me-2" aria-hidden="true">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M5.25 7.5A2.25 2.25 0 017.5 5.25h9a2.25 2.25 0 012.25 2.25v9a2.25 2.25 0 01-2.25 2.25h-9a2.25 2.25 0 01-2.25-2.25v-9z"
                  />
                </CustomIcon>
                {t('writer.stopGenerating')}
              </Button>
            ) : (
              <Button
                onClick={handleGenerate}
                disabled={isGenerateDisabled()}
                className="w-full min-h-touch py-3 text-base shadow-lg touch-manipulation"
              >
                <Icon name="sparkles" size="md" className="me-2" aria-hidden="true" />
                {t('common.generate')}
              </Button>
            )}
          </div>

          {/* QNBS-v3: PR-C1 — deterministic, self-hosted LanguageTool grammar check (no AI tokens),
              separate from the AI generation flow above. Hidden for LanguageTool-unsupported locales. */}
          <div className="flex-shrink-0 pt-3 mt-1 border-t border-[var(--sc-border-subtle)]">
            <GrammarCheckPanel />
          </div>
        </CardContent>
      </Card>
    </div>
  );
});
ToolsPanel.displayName = 'ToolsPanel';

export { ToolsPanel };

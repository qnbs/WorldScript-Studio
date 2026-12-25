import type { FC } from 'react';
import React, { useEffect, useState } from 'react';
import { ICONS } from '../constants';
import { TemplateViewContext, useTemplateViewContext } from '../contexts/TemplateViewContext';
import { useTemplateView } from '../hooks/useTemplateView';
import { useTranslation } from '../hooks/useTranslation';
import { fetchCommunityTemplates } from '../services/communityTemplateService';
import type { CommunityTemplate, Template, View } from '../types';
import { AddNewCard } from './ui/AddNewCard';
import { Button } from './ui/Button';
import { Card, CardContent, CardHeader } from './ui/Card';
import { Input } from './ui/Input';
import { Modal } from './ui/Modal';
import { SectionIcon } from './ui/SectionIcon';
import { Spinner } from './ui/Spinner';
import { Textarea } from './ui/Textarea';

// --- SUB-COMPONENTS ---

const TemplateCard: FC<{ template: Template; animationIndex: number }> = React.memo(
  ({ template, animationIndex }) => {
    const { t, openPreviewModal } = useTemplateViewContext();
    return (
      <Card
        className="relative flex flex-col group text-left transition-all duration-200 hover:-translate-y-1 animate-in"
        style={{ '--index': animationIndex } as React.CSSProperties}
      >
        <CardHeader>
          <h3 className="text-xl font-bold text-[var(--sc-text-primary)] transition-colors">
            {t(template.name)}
          </h3>
          <span
            className={`inline-block px-2 py-1 text-xs font-semibold rounded-full mt-2 ${template.type === 'Genre' ? 'bg-[var(--accent-2-background)] text-[var(--accent-2-text)] border border-[var(--accent-2-border)]' : 'bg-[var(--accent-3-background)] text-[var(--accent-3-text)] border border-[var(--accent-3-border)]'}`}
          >
            {t(`templates.types.${template.type}`)}
          </span>
        </CardHeader>
        <CardContent className="flex-grow space-y-4">
          <p className="text-sm text-[var(--sc-text-muted)]">{t(template.description)}</p>
          <div className="flex flex-wrap gap-2">
            {template.tags.map((tag) => (
              <span
                key={tag}
                className="px-2 py-1 text-xs bg-[var(--sc-surface-overlay)]/80 text-[var(--sc-text-secondary)] rounded-md"
              >
                {t(tag)}
              </span>
            ))}
          </div>
        </CardContent>
        <div className="p-4 pt-0 mt-auto">
          {/* QNBS-v3: the one button of the card; before: stretches its click over the whole card without a button inside a button. */}
          <Button
            onClick={() => openPreviewModal(template)}
            aria-label={`${t('templates.previewAndRemix')}: ${t(template.name)}`}
            className="!static w-full !overflow-visible before:absolute before:inset-0 active:!scale-100"
          >
            {t('templates.previewAndRemix')}
          </Button>
        </div>
      </Card>
    );
  },
);
TemplateCard.displayName = 'TemplateCard';

const PreviewModal: FC = () => {
  const {
    t,
    selectedTemplate,
    closeModal,
    remixedSections,
    isRemixMode,
    setIsRemixMode,
    draggedItem,
    dragOverItem,
    handleDragSort,
    updateRemixedSectionTitle,
    addRemixedSection,
    deleteRemixedSection,
    aiConcept,
    setAiConcept,
    isAiLoading,
    handleAiApply,
    handleStandardApply,
  } = useTemplateViewContext();

  if (!selectedTemplate) return null;

  return (
    <Modal
      isOpen={true}
      onClose={closeModal}
      title={t('templates.modal.title', { name: t(selectedTemplate.name) })}
      size="xl"
    >
      <div className="flex flex-col md:grid md:grid-cols-2 gap-8">
        <div className="order-1 md:order-2 md:border-l border-[var(--sc-border-subtle)]/50 md:pl-8">
          <h3 className="text-lg font-semibold text-[var(--sc-text-primary)] mb-2">
            {t('templates.modal.ai.title')}
          </h3>
          <p className="text-sm text-[var(--sc-text-muted)] mb-3">
            {t('templates.modal.ai.description')}
          </p>
          <Textarea
            placeholder={t('templates.modal.ai.placeholder')}
            value={aiConcept}
            onChange={(e) => setAiConcept(e.target.value)}
            rows={4}
          />
          <div className="mt-6 flex flex-col sm:flex-row-reverse gap-3">
            <Button
              onClick={handleAiApply}
              disabled={isAiLoading || !aiConcept}
              className="w-full sm:w-auto"
            >
              {isAiLoading ? (
                <Spinner />
              ) : (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={1.5}
                  stroke="currentColor"
                  className="w-5 h-5 mr-2"
                >
                  {ICONS.SPARKLES}
                </svg>
              )}
              {t('templates.modal.ai.button')}
            </Button>
            <Button onClick={handleStandardApply} variant="secondary" className="w-full sm:w-auto">
              {t('templates.modal.standardButton')}
            </Button>
          </div>
        </div>
        <div className="order-2 md:order-1 border-t md:border-t-0 border-[var(--sc-border-subtle)]/50 pt-6 md:pt-0">
          <h3 className="text-lg font-semibold text-[var(--sc-text-primary)] mb-2">
            {isRemixMode ? t('templates.remix.title') : t('templates.modal.sectionsTitle')}
          </h3>
          <p className="text-sm text-[var(--sc-text-muted)] mb-4">
            {isRemixMode ? t('templates.remix.description') : t('templates.remix.descriptionHint')}
          </p>
          <ul className="space-y-2 max-h-64 sm:max-h-96 overflow-y-auto bg-[var(--glass-bg)] p-2 rounded-md border border-[var(--sc-border-subtle)]/50 list-none">
            {remixedSections.map((sec, i) => (
              <li
                key={sec.id}
                draggable={isRemixMode}
                onDragStart={() => {
                  if (isRemixMode) draggedItem.current = i;
                }}
                onDragEnter={() => {
                  if (isRemixMode) dragOverItem.current = i;
                }}
                onDragEnd={handleDragSort}
                onDragOver={(e) => isRemixMode && e.preventDefault()}
                className={`flex items-start gap-2 p-2 rounded-md ${isRemixMode ? 'bg-[var(--sc-text-primary)]/5 cursor-move' : 'bg-transparent'}`}
              >
                {isRemixMode && (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={1.5}
                    stroke="currentColor"
                    className="w-5 h-5 text-[var(--sc-text-muted)] flex-shrink-0 mt-1.5"
                  >
                    {ICONS.GRIP_VERTICAL}
                  </svg>
                )}
                {isRemixMode ? (
                  <Input
                    value={sec.title}
                    onChange={(e) => updateRemixedSectionTitle(sec.id, e.target.value)}
                    disabled={!isRemixMode}
                    className="bg-transparent border-0 text-[var(--sc-text-secondary)] h-auto focus:ring-1 focus:bg-[var(--sc-surface-overlay)] disabled:cursor-default"
                  />
                ) : (
                  <div className="flex-1 min-w-0">
                    <span className="text-sm font-medium text-[var(--sc-text-secondary)]">
                      {sec.title}
                    </span>
                    {/* QNBS-v3: Show section guidance from community templates — hidden in remix mode to keep editing clean */}
                    {sec.description && (
                      <p className="text-xs text-[var(--sc-text-muted)] mt-0.5 leading-relaxed">
                        {sec.description}
                      </p>
                    )}
                  </div>
                )}
                {isRemixMode && (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => addRemixedSection(i)}
                      aria-label={t('outline.result.addTooltip')}
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth={1.5}
                        stroke="currentColor"
                        className="w-5 h-5"
                      >
                        {ICONS.ADD}
                      </svg>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => deleteRemixedSection(sec.id)}
                      aria-label={t('outline.result.deleteTooltip')}
                      className="text-[var(--sc-danger-fg)] hover:bg-[var(--sc-danger-bg)]"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth={1.5}
                        stroke="currentColor"
                        className="w-5 h-5"
                      >
                        {ICONS.TRASH}
                      </svg>
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
          {!isRemixMode && (
            <Button
              variant="secondary"
              onClick={() => setIsRemixMode(true)}
              className="w-full mt-3"
            >
              {t('templates.remix.button')}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
};

const CreateCustomModal: FC = () => {
  const {
    t,
    closeModal,
    customConcept,
    setCustomConcept,
    customElements,
    setCustomElements,
    customNumSections,
    setCustomNumSections,
    isAiLoading,
    handleGenerateCustom,
  } = useTemplateViewContext();
  return (
    <Modal isOpen={true} onClose={closeModal} title={t('templates.custom.modalTitle')} size="lg">
      <div className="space-y-4">
        <p className="text-[var(--sc-text-secondary)]">{t('templates.custom.modalDescription')}</p>
        <div>
          <label
            htmlFor="custom-concept"
            className="block text-sm font-medium text-[var(--sc-text-secondary)] mb-2"
          >
            {t('templates.custom.conceptLabel')}
          </label>
          <Textarea
            id="custom-concept"
            placeholder={t('templates.custom.conceptPlaceholder')}
            value={customConcept}
            onChange={(e) => setCustomConcept(e.target.value)}
            rows={3}
          />
        </div>
        <div>
          <label
            htmlFor="custom-elements"
            className="block text-sm font-medium text-[var(--sc-text-secondary)] mb-2"
          >
            {t('templates.custom.elementsLabel')}
          </label>
          <Input
            id="custom-elements"
            placeholder={t('templates.custom.elementsPlaceholder')}
            value={customElements}
            onChange={(e) => setCustomElements(e.target.value)}
          />
        </div>
        <div>
          <label
            htmlFor="custom-sections"
            className="block text-sm font-medium text-[var(--sc-text-secondary)] mb-2"
          >
            {t('templates.custom.sectionsLabel')}
          </label>
          <Input
            id="custom-sections"
            type="number"
            value={customNumSections}
            onChange={(e) => setCustomNumSections(Number(e.target.value))}
            min="3"
            max="50"
          />
        </div>
        <div className="flex justify-end pt-4">
          <Button
            onClick={handleGenerateCustom}
            disabled={isAiLoading || !customConcept || !customElements}
            className="w-full sm:w-auto"
          >
            {isAiLoading ? (
              <Spinner />
            ) : (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={1.5}
                stroke="currentColor"
                className="w-5 h-5 mr-2"
              >
                {ICONS.SPARKLES}
              </svg>
            )}
            {t('templates.custom.generateButton')}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

// ─── Community Template Components ───────────────────────────────────────────

const CommunityTemplateCard: FC<{
  template: CommunityTemplate;
  onApply: (t: CommunityTemplate) => void;
  animationIndex: number;
}> = React.memo(({ template, onApply, animationIndex }) => {
  const { t: _t } = useTranslation();
  const [expanded, setExpanded] = React.useState(false);
  return (
    <Card
      className="flex flex-col group text-left transition-all duration-200 hover:-translate-y-1 animate-in"
      style={{ '--index': animationIndex } as React.CSSProperties}
    >
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-xl font-bold text-[var(--sc-text-primary)]">{template.name}</h3>
          {template.stars != null && (
            <span className="flex items-center gap-1 text-xs text-[var(--sc-warning-fg)] flex-shrink-0">
              ★ {template.stars}
            </span>
          )}
        </div>
        <p className="text-xs text-[var(--sc-text-muted)] mt-1">
          {_t('templates.byAuthor', { author: template.author })}
        </p>
        <div className="flex flex-wrap gap-1 mt-2">
          {template.tags.map((tag) => (
            <span
              key={tag}
              className="px-2 py-0.5 text-xs bg-[var(--sc-surface-overlay)]/80 text-[var(--sc-text-secondary)] rounded-md"
            >
              {tag}
            </span>
          ))}
        </div>
      </CardHeader>
      <CardContent className="flex-grow space-y-2">
        <p className="text-sm text-[var(--sc-text-muted)]">{template.description}</p>
        {template.arcDescription && (
          <p className="text-xs text-[var(--sc-text-secondary)] italic">
            {template.arcDescription}
          </p>
        )}
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="flex items-center gap-1 text-xs text-[var(--sc-text-muted)] hover:text-[var(--sc-accent)] transition-colors"
          aria-expanded={expanded}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 20 20"
            fill="currentColor"
            className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-90' : ''}`}
          >
            <path
              fillRule="evenodd"
              d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
              clipRule="evenodd"
            />
          </svg>
          {expanded ? _t('templates.hideSections') : _t('templates.showSections')} (
          {template.sections.length})
        </button>
        {/* QNBS-v3: Section preview shown inline so users know what they're applying before committing */}
        {expanded && (
          <ol className="mt-2 space-y-2 list-none">
            {template.sections.map((sec, i) => (
              <li key={sec.title} className="text-xs">
                <span className="font-medium text-[var(--sc-text-secondary)]">
                  {i + 1}. {sec.title}
                </span>
                {sec.description && (
                  <p className="mt-0.5 text-[var(--sc-text-muted)] leading-relaxed">
                    {sec.description}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </CardContent>
      <div className="p-4 pt-0 mt-auto">
        <Button className="w-full" onClick={() => onApply(template)}>
          {_t('templates.applyAsProject')}
        </Button>
      </div>
    </Card>
  );
});
CommunityTemplateCard.displayName = 'CommunityTemplateCard';

const CommunityTab: FC = () => {
  const [templates, setTemplates] = useState<CommunityTemplate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isFallback, setIsFallback] = useState(false);
  const { t: _t, applyCommunityTemplate } = useTemplateViewContext();
  const { language } = useTranslation();

  useEffect(() => {
    const ac = new AbortController();
    setIsLoading(true);
    fetchCommunityTemplates(language, ac.signal)
      .then((res) => {
        setTemplates(res.templates);
        setIsFallback(Boolean(res.isFallback));
      })
      .catch((e) => {
        if (e?.name !== 'AbortError') setError(String(e));
      })
      .finally(() => setIsLoading(false));
    return () => ac.abort();
    // QNBS-v3: re-fetch when language changes so locale-specific template files are loaded.
  }, [language]);

  // QNBS-v3: create the project directly via the view hook (setManuscript/setOutline + navigate).
  // The previous `*:applyTemplate` window event had no listener, so this was a silent no-op.
  const handleApply = (ct: CommunityTemplate) => {
    applyCommunityTemplate(ct);
  };

  if (isLoading)
    return (
      <div className="flex justify-center py-20">
        <Spinner className="w-10 h-10" />
      </div>
    );
  if (error)
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-[var(--sc-text-muted)]">
        <p className="text-sm">{_t('templates.communityError')}</p>
        <p className="text-xs opacity-60">{error}</p>
      </div>
    );

  return (
    <div>
      {isFallback && (
        <div className="mb-6 p-3 rounded-lg bg-[var(--sc-warning-bg)] border border-[var(--sc-warning-border)] text-sm text-[var(--sc-warning-fg)]">
          {_t('templates.offlineFallback')}
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {templates.map((ct, i) => (
          <CommunityTemplateCard
            key={ct.id}
            template={ct}
            onApply={handleApply}
            animationIndex={i}
          />
        ))}
      </div>
    </div>
  );
};

// ─── Main Template View UI ────────────────────────────────────────────────────

const TemplateViewUI: FC = () => {
  const { t, filter, setFilter, filteredTemplates, modalState, setModalState } =
    useTemplateViewContext();
  const [activeTab, setActiveTab] = useState<'local' | 'community'>('local');

  return (
    <div>
      {/* QNBS-v3: view-level header with colored SSOT icon */}
      <div className="flex items-center gap-3 mb-6">
        <SectionIcon section="templates" size="lg" />
        <h1 className="text-2xl font-bold text-[var(--sc-text-primary)]">
          {t('sidebar.templates')}
        </h1>
      </div>
      {/* Tab Switcher */}
      <div className="flex items-center gap-2 mb-6 border-b border-[var(--sc-border-subtle)] pb-4">
        <button
          type="button"
          onClick={() => setActiveTab('local')}
          className={`px-4 py-2 text-sm font-semibold rounded-t-md transition-colors ${activeTab === 'local' ? 'text-[var(--sc-text-primary)] border-b-2 border-[var(--sc-accent)] -mb-px' : 'text-[var(--sc-text-muted)] hover:text-[var(--sc-text-secondary)]'}`}
        >
          {t('templates.tabs.myTemplates')}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('community')}
          className={`px-4 py-2 text-sm font-semibold rounded-t-md transition-colors ${activeTab === 'community' ? 'text-[var(--sc-text-primary)] border-b-2 border-[var(--sc-accent)] -mb-px' : 'text-[var(--sc-text-muted)] hover:text-[var(--sc-text-secondary)]'}`}
        >
          🌐 {t('templates.tabs.community')}
        </button>
      </div>

      {activeTab === 'community' ? (
        <CommunityTab />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 mb-8">
            {(['All', 'Structure', 'Genre'] as const).map((f) => (
              <Button
                key={f}
                variant={filter === f ? 'primary' : 'secondary'}
                onClick={() => setFilter(f)}
                className="rounded-full px-4 text-sm"
              >
                {t(`templates.filters.${f}`)}
              </Button>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            <div className="animate-in" style={{ '--index': 0 } as React.CSSProperties}>
              <AddNewCard
                title={t('templates.custom.title')}
                description={t('templates.custom.description')}
                onClick={() => setModalState('create')}
                icon={ICONS.SPARKLES}
              />
            </div>
            {filteredTemplates.map((template, index) => (
              <TemplateCard key={template.id} template={template} animationIndex={index + 1} />
            ))}
          </div>
          {modalState === 'preview' && <PreviewModal />}
          {modalState === 'create' && <CreateCustomModal />}
        </>
      )}
    </div>
  );
};

export const TemplateView: React.FC<{ onNavigate: (view: View) => void }> = ({ onNavigate }) => {
  // Explicitly casting onNavigate to fit internal hook needs if necessary, but changing prop type above is cleaner
  const contextValue = useTemplateView({
    onNavigate: onNavigate as (view: 'manuscript') => void,
  });
  return (
    <TemplateViewContext.Provider value={contextValue}>
      <TemplateViewUI />
    </TemplateViewContext.Provider>
  );
};

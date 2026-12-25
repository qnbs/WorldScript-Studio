import type { ComponentProps, FC, ReactNode } from 'react';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { Spinner } from '../ui/Spinner';

/** One kind of help: what it does, and below it what came out. */
const Help: FC<{
  icon: ComponentProps<typeof Icon>['name'];
  title: string;
  hint: string;
  isBusy: boolean;
  isPossible: boolean;
  onStart: () => void;
  children?: ReactNode;
}> = ({ icon, title, hint, isBusy, isPossible, onStart, children }) => (
  <li>
    <button
      type="button"
      onClick={onStart}
      disabled={isBusy || !isPossible}
      className="flex min-h-touch w-full items-start gap-3 rounded-sc-md px-3 py-2.5 text-start transition-colors hover:bg-[var(--sc-surface-overlay)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)] disabled:cursor-not-allowed disabled:hover:bg-transparent"
    >
      {isBusy ? (
        <span aria-hidden="true" className="mt-0.5 flex-shrink-0">
          <Spinner className="size-5" />
        </span>
      ) : (
        <Icon
          name={icon}
          size="md"
          className="mt-0.5 flex-shrink-0 text-[var(--sc-text-secondary)]"
          aria-hidden
        />
      )}
      <span className={isPossible ? '' : 'opacity-60'}>
        <span className="block text-sm font-semibold text-[var(--sc-text-primary)]">{title}</span>
        <span className="block text-sm text-[var(--sc-text-secondary)]">{hint}</span>
      </span>
    </button>
    {children}
  </li>
);

const Corrections: FC = () => {
  const { t, proofreadSuggestions, applyProofreadSuggestion, dismissProofreadSuggestion } =
    useManuscriptViewContext();
  return (
    <ul className="space-y-2 px-3 pb-2">
      {proofreadSuggestions.map(({ original, suggestion, explanation }, at) => (
        <li
          key={`${original}-${suggestion}`}
          className="rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-base)] p-3 text-sm"
        >
          <p className="[overflow-wrap:anywhere]">
            <del className="block text-[var(--sc-danger-fg)]">{original}</del>
            <ins className="block font-semibold text-[var(--sc-success-fg)] no-underline">
              {suggestion}
            </ins>
          </p>
          <p className="mt-1 text-[var(--sc-text-secondary)]">{explanation}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              className="min-h-touch"
              onClick={() => applyProofreadSuggestion(at)}
            >
              {t('manuscript.ai.apply')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="min-h-touch"
              onClick={() => dismissProofreadSuggestion(at)}
            >
              {t('manuscript.ai.discard')}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
};

const LoglineDialog: FC = () => {
  const {
    t,
    isLoglineModalOpen,
    setIsLoglineModalOpen,
    isAiLoading,
    loglineSuggestions,
    selectLogline,
  } = useManuscriptViewContext();
  const hasNothing = !isAiLoading && loglineSuggestions.length === 0;
  return (
    <Modal
      isOpen={isLoglineModalOpen}
      onClose={() => setIsLoglineModalOpen(false)}
      title={t('dashboard.loglineModal.title')}
    >
      {isAiLoading && (
        <div className="flex min-h-[200px] flex-col items-center justify-center">
          <Spinner className="w-8 h-8" label={t('dashboard.loglineModal.loading')} />
          <p className="mt-4 text-[var(--sc-text-secondary)]">
            {t('dashboard.loglineModal.loading')}
          </p>
        </div>
      )}
      {hasNothing && (
        <p className="flex min-h-[200px] items-center justify-center text-center text-[var(--sc-danger-fg)]">
          {t('outline.error.generationFailed')}
        </p>
      )}
      <ul className="space-y-3">
        {!isAiLoading &&
          loglineSuggestions.map((line) => (
            <li key={line}>
              <button
                type="button"
                onClick={() => selectLogline(line)}
                className="w-full rounded-sc-md border border-[var(--sc-border-subtle)] p-4 text-start text-[var(--sc-text-primary)] transition-colors hover:bg-[var(--sc-surface-overlay)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)]"
              >
                {line}
              </button>
            </li>
          ))}
      </ul>
    </Modal>
  );
};

function useProofreadHint(): string {
  const { t, proofreadSuggestions, isProofread } = useManuscriptViewContext();
  const count = proofreadSuggestions.length;
  if (count > 0) return t('manuscript.ai.suggestions', { count: String(count) });
  return t(isProofread ? 'manuscript.ai.noSuggestions' : 'manuscript.ai.proofreadHint');
}

/** Everything that hands text to an AI service, apart from the plain details. */
export const AiHelpPanel: FC = () => {
  const {
    t,
    activeSection,
    isProofreading,
    handleProofread,
    isSceneVisualizing,
    handleVisualizeScene,
    sceneImagePreviewUrl,
    isAiLoading,
    handleGenerateLoglines,
  } = useManuscriptViewContext();
  const proofreadHint = useProofreadHint();
  const hasText = Boolean(activeSection?.content?.trim());
  const isBusy = isProofreading || isSceneVisualizing || isAiLoading;
  return (
    <div className="p-1 pb-4" aria-busy={isBusy}>
      <p role="status" className="sr-only">
        {isBusy ? t('manuscript.inspector.aiWorkingStatus') : ''}
      </p>
      <ul className="space-y-1">
        <Help
          icon="check"
          title={t('manuscript.grammar.checkButton')}
          hint={proofreadHint}
          isBusy={isProofreading}
          isPossible={hasText}
          onStart={handleProofread}
        >
          <Corrections />
        </Help>
        <Help
          icon="photo"
          title={t('manuscript.visualize.button')}
          hint={t('manuscript.visualize.hint')}
          isBusy={isSceneVisualizing}
          isPossible={hasText}
          onStart={handleVisualizeScene}
        >
          {sceneImagePreviewUrl && (
            <img
              src={sceneImagePreviewUrl}
              alt=""
              className="mx-3 mb-2 max-h-64 w-[calc(100%-1.5rem)] rounded-sc-md border border-[var(--sc-border-subtle)] object-contain"
            />
          )}
        </Help>
        <Help
          icon="sparkles"
          title={t('manuscript.ai.logline')}
          hint={t('manuscript.ai.loglineHint')}
          isBusy={isAiLoading}
          isPossible
          onStart={handleGenerateLoglines}
        />
      </ul>
      <p className="mx-3 mt-4 border-t border-[var(--sc-border-subtle)] pt-4 text-xs text-[var(--sc-text-secondary)]">
        {t('manuscript.ai.note')}
      </p>
      <LoglineDialog />
    </div>
  );
};

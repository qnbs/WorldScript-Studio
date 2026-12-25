import type { FC, ReactNode } from 'react';
import { ActionCreators as UndoAction } from 'redux-undo';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { ICONS } from '../constants';
import { selectCanRedo, selectCanUndo } from '../features/project/projectSelectors';
import { useTranslation } from '../hooks/useTranslation';
import { CustomIcon } from './ui/Icon';

const StepButton: FC<{
  label: string;
  isPossible: boolean;
  onClick: () => void;
  icon: ReactNode;
}> = ({ label, isPossible, onClick, icon }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!isPossible}
    className="flex min-h-touch min-w-touch items-center justify-center rounded-lg text-[var(--sc-text-secondary)] transition-all hover:bg-[var(--sc-surface-overlay)] hover:text-[var(--sc-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)] disabled:cursor-not-allowed disabled:opacity-30"
    aria-label={label}
    title={label}
  >
    <CustomIcon className="w-5 h-5" aria-hidden="true">
      {icon}
    </CustomIcon>
  </button>
);

/** One step back or forward in the project. Where room is short, "forward" shows only when there is something to redo. */
export const UndoRedo: FC<{ isCompact?: boolean }> = ({ isCompact = false }) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const canUndo = useAppSelector(selectCanUndo);
  const canRedo = useAppSelector(selectCanRedo);
  return (
    <div className="flex flex-shrink-0 items-center">
      <StepButton
        label={t('common.undo')}
        isPossible={canUndo}
        onClick={() => dispatch(UndoAction.undo())}
        icon={ICONS.UNDO}
      />
      {(canRedo || !isCompact) && (
        <StepButton
          label={t('common.redo')}
          isPossible={canRedo}
          onClick={() => dispatch(UndoAction.redo())}
          icon={ICONS.REDO}
        />
      )}
    </div>
  );
};

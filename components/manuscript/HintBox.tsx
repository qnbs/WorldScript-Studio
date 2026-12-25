import type { FC, KeyboardEvent, RefObject } from 'react';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';

/** Moves with the arrow keys between the suggestions. */
function moveFocus(event: KeyboardEvent<HTMLElement>): void {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const buttons = [...event.currentTarget.querySelectorAll('button')];
  const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
  buttons.at((at + step) % buttons.length)?.focus();
}

interface HintBoxProps {
  title: string;
  suggestions: readonly string[];
  hintRef: RefObject<HTMLFieldSetElement | null>;
  onChoose: (suggestion: string) => void;
  onLeave: () => void;
}

/** The suggestions for one word, as a group of buttons. */
export const HintBox: FC<HintBoxProps> = ({ title, suggestions, hintRef, onChoose, onLeave }) => {
  const { t } = useManuscriptViewContext();
  return (
    <fieldset
      ref={hintRef}
      aria-label={title}
      data-testid="correction-hint"
      onKeyDown={(event) => (event.key === 'Escape' ? onLeave() : moveFocus(event))}
      className="absolute z-20 max-w-72 rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] p-1 shadow-sc-lg"
    >
      <p className="px-2 pt-1 text-xs text-[var(--sc-text-secondary)]">{title}</p>
      {suggestions.length === 0 && (
        <p className="px-2 py-1 text-sm text-[var(--sc-text-secondary)]">
          {t('writer.grammar.noSuggestions')}
        </p>
      )}
      <div className="flex flex-wrap gap-1 px-1 py-1.5">
        {suggestions.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            onClick={() => onChoose(suggestion)}
            className="min-h-touch rounded-sc-md px-3 text-sm font-semibold text-[var(--sc-text-primary)] hover:bg-[var(--sc-surface-overlay)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)]"
          >
            {suggestion}
          </button>
        ))}
      </div>
      <p className="px-2 pb-1 text-xs text-[var(--sc-text-secondary)] any-pointer-coarse:hidden">
        {t('manuscript.spellcheck.shortcut')}
      </p>
    </fieldset>
  );
};

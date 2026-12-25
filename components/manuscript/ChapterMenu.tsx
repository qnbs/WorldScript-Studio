import { type FC, type KeyboardEvent, memo, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import { AnchoredPopover } from '../ui/AnchoredPopover';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';

const WIDTH = 224;

interface Chapter {
  chapter: { id: string; title: string };
  index: number;
  words: number;
}

interface ChapterMenuProps extends Chapter {
  className: string;
  t: (key: string, params?: Record<string, string>) => string;
}

/** Escape and Tab close the menu, and nothing around it hears of them, such as the drawer on the phone. */
function closesMenu(event: KeyboardEvent<HTMLElement>): boolean {
  if (event.key !== 'Escape' && event.key !== 'Tab') return false;
  event.preventDefault();
  event.stopPropagation();
  return true;
}

/** What can be done with a chapter besides opening it. */
function useActions(index: number, onDelete: () => void) {
  const { t, manuscript, handleMoveSection } = useManuscriptViewContext();
  const last = manuscript.length - 1;
  return [
    {
      icon: 'chevron-up',
      label: t('common.moveUp'),
      isPossible: index > 0,
      run: () => handleMoveSection(index, 'up'),
    },
    {
      icon: 'chevron-down',
      label: t('common.moveDown'),
      isPossible: index < last,
      run: () => handleMoveSection(index, 'down'),
    },
    {
      icon: 'trash',
      label: t('manuscript.deleteSection'),
      isPossible: last > 0,
      run: onDelete,
    },
  ] as const;
}

/** Goes from item to item with the arrow keys, Home and End. */
function moveFocus(event: KeyboardEvent<HTMLElement>): void {
  const items = [...event.currentTarget.querySelectorAll('button:enabled')];
  const at = items.indexOf(event.target as HTMLButtonElement);
  const next = {
    ArrowDown: (at + 1) % items.length,
    ArrowUp: (at - 1 + items.length) % items.length,
    Home: 0,
    End: items.length - 1,
  }[event.key];
  const item = next === undefined ? null : items[next];
  if (!(item instanceof HTMLElement)) return;
  event.preventDefault();
  item.focus();
}

const Items: FC<{ index: number; name: string; onClose: () => void; onDelete: () => void }> = ({
  index,
  name,
  onClose,
  onDelete,
}) => {
  const actions = useActions(index, onDelete);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => menuRef.current?.querySelector<HTMLElement>('button:enabled')?.focus(), []);
  return (
    <div
      ref={menuRef}
      role="menu"
      tabIndex={-1}
      aria-label={name}
      onKeyDown={(event) => (closesMenu(event) ? onClose() : moveFocus(event))}
      className="p-1"
    >
      {actions.map(({ icon, label, isPossible, run }) => (
        <button
          key={icon}
          type="button"
          role="menuitem"
          tabIndex={-1}
          disabled={!isPossible}
          onClick={() => {
            onClose();
            run();
          }}
          className={`flex min-h-touch w-full items-center gap-3 rounded-sc-md px-3 text-start text-sm hover:bg-[var(--sc-surface-overlay)] focus-visible:bg-[var(--sc-surface-overlay)] focus-visible:outline-none disabled:opacity-40 ${
            icon === 'trash' ? 'text-[var(--sc-danger-fg)]' : 'text-[var(--sc-text-primary)]'
          }`}
        >
          <Icon name={icon} size="sm" aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
};

/** Asks before a chapter with text goes. */
const DeleteQuestion: FC<Chapter & { onClose: () => void; onDelete: () => void }> = ({
  chapter,
  words,
  onClose,
  onDelete,
}) => {
  const { t, language } = useManuscriptViewContext();
  // The row is moved into place with a transform, which would trap the dialog inside it.
  return createPortal(
    <Modal
      isOpen
      variant="alertdialog"
      onClose={onClose}
      title={t('manuscript.deleteQuestion', { title: chapter.title })}
    >
      <p className="text-sm text-[var(--sc-text-secondary)]">
        {t('manuscript.deleteHint', { count: words.toLocaleString(language) })}
      </p>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button variant="danger" onClick={onDelete}>
          {t('manuscript.deleteSection')}
        </Button>
      </div>
    </Modal>,
    document.body,
  );
};

/** Whether the menu is open; a click or the focus anywhere else closes it. */
function useOpenMenu() {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const closeOutside = ({ target }: Event) => {
      const isInside = [layerRef, triggerRef].some((ref) => ref.current?.contains(target as Node));
      if (!isInside) setIsOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [isOpen]);
  return { isOpen, setIsOpen, triggerRef, layerRef };
}

/** The button at the end of a row in the chapter list, and the menu it opens. */
export const ChapterMenu = memo<ChapterMenuProps>(({ className, t, ...chapter }) => {
  const { handleDeleteSection } = useManuscriptViewContext();
  const { isOpen, setIsOpen, triggerRef, layerRef } = useOpenMenu();
  const [isAsking, setIsAsking] = useState(false);

  const close = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const remove = () => handleDeleteSection(chapter.chapter.id);
  const label = t('manuscript.chapterMenu', { title: chapter.chapter.title });
  return (
    <span className={className}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={label}
        onClick={() => setIsOpen((open) => !open)}
        onKeyDown={(event) => {
          if (isOpen && closesMenu(event)) close();
        }}
        className="flex size-11 items-center justify-center rounded-sc-md text-[var(--sc-text-secondary)] hover:bg-[var(--sc-surface-overlay)] hover:text-[var(--sc-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)] md:pointer-fine:size-7"
      >
        <Icon name="ellipsis-horizontal" size="sm" aria-hidden />
      </button>
      {isOpen && (
        <AnchoredPopover triggerRef={triggerRef} layerRef={layerRef} panelWidth={WIDTH}>
          <Items
            index={chapter.index}
            name={label}
            onClose={close}
            onDelete={chapter.words > 0 ? () => setIsAsking(true) : remove}
          />
        </AnchoredPopover>
      )}
      {isAsking && (
        <DeleteQuestion {...chapter} onClose={() => setIsAsking(false)} onDelete={remove} />
      )}
    </span>
  );
});
ChapterMenu.displayName = 'ChapterMenu';

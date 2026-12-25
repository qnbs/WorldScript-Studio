import { type ComponentProps, type FC, useRef, useState } from 'react';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import { projectActions } from '../../features/project/projectSlice';
import { logger } from '../../services/logger';
import {
  chaptersFromFile,
  chaptersFromMarkdown,
  type ImportedChapter,
  TEXT_FILES,
} from '../../services/textImport';
import type { StorySection } from '../../types';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { Textarea } from '../ui/Textarea';

const Option: FC<{
  icon: ComponentProps<typeof Icon>['name'];
  title: string;
  hint: string;
  onClick: () => void;
}> = ({ icon, title, hint, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="pointer-events-auto flex min-h-touch max-w-full items-start gap-3 rounded-sc-md py-2 text-start hover:bg-[var(--sc-surface-overlay)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)]"
  >
    <Icon name={icon} size="md" className="mt-0.5 flex-shrink-0" aria-hidden />
    <span>
      <span className="block text-sm font-semibold text-[var(--sc-text-primary)]">{title}</span>
      <span className="block text-sm text-[var(--sc-text-secondary)]">{hint}</span>
    </span>
  </button>
);

/** Asks for a file or pasted text and hands over the chapters found in it. */
const BringTextDialog: FC<{
  onClose: () => void;
  onChapters: (chapters: ImportedChapter[]) => void;
}> = ({ onClose, onChapters }) => {
  const { t } = useManuscriptViewContext();
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const take = (chapters: ImportedChapter[]) => {
    if (chapters.length === 0) setMessage(t('manuscript.start.nothingFound'));
    else onChapters(chapters);
  };
  const takeFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      take(await chaptersFromFile(file));
    } catch (error) {
      logger.error('Text file could not be read:', error);
      setMessage(t('manuscript.start.unreadable'));
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={t('manuscript.start.bringText')}>
      <div className="space-y-4">
        <p className="text-sm text-[var(--sc-text-secondary)]">{t('manuscript.start.headings')}</p>
        <input
          ref={fileRef}
          type="file"
          accept={TEXT_FILES}
          hidden
          data-testid="bring-text-file"
          onChange={(e) => void takeFile(e.target.files?.[0])}
        />
        <Button variant="secondary" onClick={() => fileRef.current?.click()}>
          {t('manuscript.start.chooseFile')}
        </Button>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          aria-label={t('manuscript.start.paste')}
          placeholder={t('manuscript.start.paste')}
        />
        <p role="alert" className="text-sm text-[var(--sc-danger-fg)] empty:hidden">
          {message}
        </p>
        <Button onClick={() => take(chaptersFromMarkdown(text))}>
          {t('manuscript.start.takeOver')}
        </Button>
      </div>
    </Modal>
  );
};

function onlyEmptyChapter([only, second]: readonly StorySection[]): StorySection | null {
  if (!only || second) return null;
  return only.content.trim() ? null : only;
}

/** Ways to begin, below the first line of a project that has no text yet. */
export const StartOptions: FC<{ className?: string }> = ({ className = '' }) => {
  const { t, project, dispatch, onNavigate, editorRef } = useManuscriptViewContext();
  const [isOpen, setIsOpen] = useState(false);
  const only = onlyEmptyChapter(project.manuscript);
  if (!only) return null;

  const begin = (chapters: ImportedChapter[]) => {
    const sections = chapters.map(({ title, content }, i) =>
      i === 0
        ? { ...only, title: title || only.title, content }
        : { id: crypto.randomUUID(), title, content },
    );
    dispatch(projectActions.setManuscript(sections));
    setIsOpen(false);
    editorRef.current?.focus();
  };

  return (
    <>
      <div
        data-testid="start-options"
        className={`pointer-events-none absolute inset-x-0 top-24 z-10 ${className}`}
      >
        <div className="space-y-1 border-t border-[var(--sc-border-subtle)] pt-4">
          <Option
            icon="download"
            title={t('manuscript.start.bringText')}
            hint={t('manuscript.start.bringTextHint')}
            onClick={() => setIsOpen(true)}
          />
          <Option
            icon="panel-dock"
            title={t('manuscript.start.template')}
            hint={t('manuscript.start.templateHint')}
            onClick={() => onNavigate('templates')}
          />
        </div>
      </div>
      {isOpen && <BringTextDialog onClose={() => setIsOpen(false)} onChapters={begin} />}
    </>
  );
};

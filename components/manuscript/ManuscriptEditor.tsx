import type { FC, RefObject } from 'react';
import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useAppSelector } from '../../app/hooks';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import { useLanguageToolCheck } from '../../hooks/useLanguageToolCheck';
import { useTranslation } from '../../hooks/useTranslation';
import { useVoiceDictation } from '../../hooks/useVoiceDictation';
import { resolveEditorFontFamily } from '../../services/editorTypography';
import type { Settings } from '../../types';
import { InlineAnnotationLayer } from '../copilot/InlineAnnotationLayer';
import { DictationButton } from '../ui/DictationButton';
import { Icon } from '../ui/Icon';
import { Textarea } from '../ui/Textarea';
import { BackToWritingPlace } from './BackToWritingPlace';
import { ChapterTitle } from './ChapterTitle';
import { CorrectionHint } from './CorrectionHint';
import { EditorHighlightMirror } from './EditorHighlightMirror';
import { EditorStatsBadge } from './EditorStatsBadge';
import { typosOf } from './markedWord';
import { SceneStrip } from './SceneStrip';
import { StartOptions } from './StartOptions';

/** On the phone the names open as a sheet at the bottom. */
const MENTION_SHEET: React.CSSProperties = {
  bottom: '0',
  left: '0',
  right: '0',
  width: '100%',
  maxHeight: '50vh',
  borderTop: '1px solid var(--sc-border-subtle)',
  borderRadius: '16px 16px 0 0',
};

// QNBS-v3: a line of about 65 characters in the middle, while the scroll bar stays at the edge. From tablet width up the margin also has room for the scene strip. The writing field and its mirror share this, or the letters drift apart.
const COLUMN = 'px-[max(1rem,calc((100%-36rem)/2))] md:px-[max(3rem,calc((100%-36rem)/2))]';
const FOCUS_COLUMN = 'px-[max(3rem,calc((100%-42rem)/2))] pt-12';

/** On the phone the button is in the bar above, where it covers no text. */
const FieldDictation: FC<{ targetRef: RefObject<HTMLTextAreaElement | null> }> = (props) => (
  <div className="hidden md:block">
    <DictationButton {...props} />
  </div>
);

interface Scrollable {
  scrollTop: number;
  scrollLeft: number;
}

function scrollTo(target: Scrollable | null, { scrollTop, scrollLeft }: Scrollable): void {
  if (!target) return;
  target.scrollTop = scrollTop;
  target.scrollLeft = scrollLeft;
}

/** The field scrolls, and the visible text layer follows it (#341). */
function useLayerFollowsField(
  editorRef: RefObject<HTMLTextAreaElement | null>,
  sectionId: string | undefined,
  content: string,
) {
  const layerRef = useRef<HTMLDivElement>(null);
  const shownSectionId = useRef(sectionId);

  // QNBS-v3 (#344): another chapter starts at the top; with new text the place is taken over again, because the field can scroll before the layer has grown.
  useEffect(() => {
    if (shownSectionId.current !== sectionId) {
      shownSectionId.current = sectionId;
      scrollTo(editorRef.current, { scrollTop: 0, scrollLeft: 0 });
      scrollTo(layerRef.current, { scrollTop: 0, scrollLeft: 0 });
    } else if (content && editorRef.current) {
      scrollTo(layerRef.current, editorRef.current);
    }
  }, [sectionId, content, editorRef]);

  const handleScroll = (e: React.UIEvent<HTMLTextAreaElement>) =>
    scrollTo(layerRef.current, e.currentTarget);
  return { layerRef, handleScroll };
}

/** The visible letters need exactly the font of the field below them, as in ui/Textarea.tsx (#341). */
function layerStyle(settings: Settings, dir: 'ltr' | 'rtl'): React.CSSProperties {
  const { editorFont, customFont, fontSize, lineSpacing } = settings;
  return {
    fontFamily: resolveEditorFontFamily(editorFont, dir, customFont?.name),
    fontSize: `${fontSize}px`,
    lineHeight: lineSpacing,
    whiteSpace: 'pre-wrap',
    wordWrap: 'break-word',
  };
}

export const ManuscriptEditor: FC<{ isFocusMode: boolean }> = React.memo(({ isFocusMode }) => {
  const {
    t,
    activeSection,
    handleContentChange,
    mentions,
    handleMentionSelect,
    mentionPosition,
    editorRef,
    activeSectionStats,
    characters,
    worlds,
  } = useManuscriptViewContext();
  const settings = useAppSelector((state) => state.settings);
  const { language, dir } = useTranslation();
  const [selectedMentionIndex, setSelectedMentionIndex] = useState(0);

  // QNBS-v3: Voice dictation — append transcript to active section content when dictation mode is on.
  useVoiceDictation(
    () => activeSection?.content ?? '',
    (text) => {
      if (activeSection) {
        handleContentChange(activeSection.id, text);
      }
    },
  );

  // QNBS-v3 (#1348): the visible letters follow in the same frame as the key; only what is computed from the text may come a moment later.
  const content = activeSection?.content ?? '';
  const deferredContent = useDeferredValue(content);

  const currentTypos = typosOf(language);

  // QNBS-v3: LanguageTool decides about marked words while it can be reached and knows the language; otherwise the list of typos does.
  const lt = useLanguageToolCheck();
  const ltCheck = lt.check;
  const ltAvailable = lt.available;
  const activeSectionId = activeSection?.id;
  useEffect(() => {
    // QNBS-v3: re-run on each settled edit; skip empty content (also makes deferredContent a real dep).
    if (!ltAvailable || !activeSectionId || deferredContent.trim().length === 0) return;
    const handle = setTimeout(() => {
      void ltCheck(activeSectionId);
    }, 700);
    return () => clearTimeout(handle);
  }, [deferredContent, activeSectionId, ltAvailable, ltCheck]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentions.length > 0 && mentionPosition) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedMentionIndex((prev) => (prev + 1) % mentions.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedMentionIndex((prev) => (prev - 1 + mentions.length) % mentions.length);
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const selectedMention = mentions[selectedMentionIndex];
        if (selectedMention) handleMentionSelect(selectedMention);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleContentChange(activeSection?.id || '', activeSection?.content || '');
      }
    }
  };

  const characterNames = useMemo(
    () => new Set(characters.map((character) => character.name.toLowerCase())),
    [characters],
  );
  const worldNames = useMemo(() => new Set(worlds.map((w) => w.name.toLowerCase())), [worlds]);

  const { layerRef: highlightRef, handleScroll } = useLayerFollowsField(
    editorRef,
    activeSection?.id,
    content,
  );

  if (!activeSection) {
    return (
      <div className="flex h-full w-full items-center justify-center text-center text-[var(--sc-text-muted)] p-4">
        <p>{t('manuscript.select')}</p>
      </div>
    );
  }

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const mentionStyle = isMobile
    ? MENTION_SHEET
    : { top: mentionPosition?.top, left: mentionPosition?.left };

  const column = isFocusMode ? FOCUS_COLUMN : COLUMN;

  const handleSelectionEvents = (e: React.SyntheticEvent<HTMLTextAreaElement>) => {
    handleContentChange(activeSection.id, e.currentTarget.value);
  };

  return (
    <div className="relative h-full flex flex-col">
      <div className={`flex-shrink-0 pt-2 ${COLUMN} ${isFocusMode ? 'hidden' : ''}`}>
        <ChapterTitle section={activeSection} />
      </div>
      <div className="relative min-h-0 flex-grow">
        {/* QNBS-v3: Phase 2 — show insight badge when there are findings for this chapter */}
        <InlineAnnotationLayer sectionTitle={activeSection.title} />
        <Textarea
          variant="overlay"
          data-testid="manuscript-editor-textarea"
          ref={editorRef}
          value={activeSection.content}
          onChange={(e) => handleContentChange(activeSection.id, e.target.value)}
          onSelect={handleSelectionEvents}
          onKeyUp={handleSelectionEvents}
          onClick={handleSelectionEvents}
          onKeyDown={handleKeyDown}
          onScroll={handleScroll}
          className={`h-full w-full leading-relaxed resize-none pt-2 pb-24 bg-transparent !border-0 focus-visible:!ring-0 focus-visible:!outline-none flex-grow caret-[var(--sc-accent)] text-transparent selection:bg-[var(--sc-accent)]/30 ${column} ${settings.advancedEditor?.nativeSpellCheck ? 'relative z-[5]' : ''}`}
          placeholder={
            activeSection.prompt ||
            t('manuscript.contentPlaceholder', { title: activeSection.title })
          }
          style={{
            fontSize: `${settings.fontSize}px`,
            lineHeight: settings.lineSpacing,
          }}
          spellCheck={settings.advancedEditor?.nativeSpellCheck ?? false}
        />
        {/* QNBS-v3 (#1348): never fade this layer while typing. In WebKitGTK repainting it cost 64 of 156 ms per key at 100,000 words. */}
        <div
          ref={highlightRef}
          data-testid="manuscript-editor-mirror"
          dir={dir}
          className={`absolute inset-0 pt-2 pb-24 leading-relaxed pointer-events-none overflow-auto ${column}`}
          style={layerStyle(settings, dir)}
          aria-hidden="true"
        >
          {content && (
            <EditorHighlightMirror
              content={content}
              characterNames={characterNames}
              worldNames={worldNames}
              typos={currentTypos}
              languageToolActive={ltAvailable}
              matches={lt.matches}
            />
          )}
        </div>
        <CorrectionHint
          key={activeSection.id}
          typos={currentTypos}
          matches={lt.matches}
          languageToolActive={ltAvailable}
          mirrorRef={highlightRef}
          text={activeSection.content}
          onChangeText={(text) => handleContentChange(activeSection.id, text)}
          onApplyMatch={(match, replacement) =>
            lt.applySuggestion(activeSection.id, match, replacement)
          }
        />
        <StartOptions className={column} />
        <SceneStrip content={deferredContent} mirrorRef={highlightRef} />
        <FieldDictation targetRef={editorRef} />
      </div>
      <EditorStatsBadge
        wordCount={activeSectionStats.wordCount}
        readTime={activeSectionStats.readTime}
      >
        <BackToWritingPlace shownContent={deferredContent} mirrorRef={highlightRef} />
      </EditorStatsBadge>
      {mentions.length > 0 && (mentionPosition !== null || isMobile) && (
        <div
          className={`absolute z-20 bg-[var(--sc-surface-raised)] border border-[var(--sc-border-subtle)] shadow-2xl overflow-hidden flex flex-col ${!isMobile ? 'rounded-md w-64' : ''}`}
          style={mentionStyle}
        >
          {isMobile && (
            <div className="flex justify-center p-3 bg-[var(--sc-surface-raised)] cursor-grab active:cursor-grabbing">
              <div className="w-12 h-1.5 bg-[var(--sc-border-subtle)] rounded-full" />
            </div>
          )}
          <div className="max-h-64 overflow-y-auto p-2">
            <p className="text-xs font-semibold text-[var(--sc-text-muted)] px-2 mb-2 uppercase tracking-wider">
              {t('manuscript.mention.suggestions')}
            </p>
            <ul className="space-y-1">
              {mentions.map((item, index) => (
                <li
                  key={item.id}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleMentionSelect(item);
                  }}
                  className={`px-3 py-3 rounded-md text-sm cursor-pointer flex items-center space-x-3 transition-colors ${index === selectedMentionIndex ? 'bg-[var(--sc-accent)] text-[var(--sc-text-on-accent)]' : 'text-[var(--sc-text-primary)] hover:bg-[var(--sc-accent)] hover:text-[var(--sc-text-on-accent)]'}`}
                >
                  {item.type === 'character' ? (
                    <div
                      className={`p-1 rounded flex-shrink-0 ${index === selectedMentionIndex ? 'bg-[var(--glass-bg-hover)]' : 'bg-[var(--sc-info-bg)]'}`}
                    >
                      <Icon
                        name="characters"
                        size="sm"
                        className={
                          index === selectedMentionIndex
                            ? 'text-[var(--sc-text-on-accent)]'
                            : 'text-[var(--sc-info-fg)]'
                        }
                      />
                    </div>
                  ) : (
                    <div
                      className={`p-1 rounded flex-shrink-0 ${index === selectedMentionIndex ? 'bg-[var(--glass-bg-hover)]' : 'bg-[var(--sc-success-bg)]'}`}
                    >
                      <Icon
                        name="world"
                        size="sm"
                        className={
                          index === selectedMentionIndex
                            ? 'text-[var(--sc-text-on-accent)]'
                            : 'text-[var(--sc-success-fg)]'
                        }
                      />
                    </div>
                  )}
                  <span className="font-medium truncate">{item.name}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
});
ManuscriptEditor.displayName = 'ManuscriptEditor';

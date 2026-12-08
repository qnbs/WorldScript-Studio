import type { FC, ReactNode } from 'react';
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useAppSelector } from '../../app/hooks';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import { useLanguageToolCheck } from '../../hooks/useLanguageToolCheck';
import { useTranslation } from '../../hooks/useTranslation';
import { useVoiceDictation } from '../../hooks/useVoiceDictation';
import { resolveEditorFontFamily } from '../../services/editorTypography';
import type { LanguageToolMatch } from '../../services/languageToolService';
import { InlineAnnotationLayer } from '../copilot/InlineAnnotationLayer';
import { DebouncedInput } from '../ui/DebouncedInput';
import { DictationButton } from '../ui/DictationButton';
import { Icon } from '../ui/Icon';
import { Textarea } from '../ui/Textarea';
import { EditorStatsBadge } from './EditorStatsBadge';

// Mock Dictionary for simple spell check (English)
const TYPOS_EN: Record<string, string> = {
  teh: 'the',
  recieve: 'receive',
  seperate: 'separate',
  occured: 'occurred',
  definately: 'definitely',
  wierd: 'weird',
  accommodate: 'accommodate',
  wich: 'which',
  thier: 'their',
  alot: 'a lot',
  wont: "won't",
  dont: "don't",
  cant: "can't",
  its: "it's",
  your: "you're",
  there: 'their',
  // biome-ignore lint/suspicious/noThenProperty: typo dictionary entry, not a thenable
  then: 'than',
};

// Mock Dictionary for simple spell check (German)
const TYPOS_DE: Record<string, string> = {
  dass: 'das',
  das: 'dass',
  warscheinlich: 'wahrscheinlich',
  nähmlich: 'nämlich',
  maschine: 'Maschine',
  wieder: 'wider',
  wider: 'wieder',
  seit: 'seid',
  seid: 'seit',
  standart: 'Standard',
  'im voraus': 'im Voraus',
  vorraus: 'Voraus',
  packet: 'Paket',
  entgültig: 'endgültig',
  rythmus: 'Rhythmus',
  haken: 'Haken',
};

export const ManuscriptEditor: FC<{ isFocusMode: boolean }> = React.memo(({ isFocusMode }) => {
  const {
    t,
    activeSection,
    handleContentChange,
    handleTitleChange,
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
  const [spellCheckPopover, setSpellCheckPopover] = useState<{
    x: number;
    y: number;
    word: string;
    // QNBS-v3: PR-C2 — `suggestion` is the legacy single fallback (TYPOS); when `match` is set the
    // popover renders the real LanguageTool message + replacement chips (offset-safe apply).
    suggestion?: string;
    message?: string;
    replacements?: string[];
    match?: LanguageToolMatch;
  } | null>(null);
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

  // QNBS-v3: Defer highlight computation so keystroke → textarea updates stay synchronous even for long scenes.
  const deferredContent = useDeferredValue(activeSection?.content ?? '');
  const isHighlightPending = deferredContent !== (activeSection?.content ?? '');
  // QNBS-v3: Pending mirror opacity preserves WCAG contrast while retaining the deferred-state cue.

  // QNBS-v3 (#341): shared with components/ui/Textarea.tsx and ContextPanel.tsx — the raw enum
  // value (e.g. 'custom') is not a valid font-family, and the highlight overlay must render the
  // exact same stack as the textarea so glyphs stay aligned.
  const editorFontFamily = resolveEditorFontFamily(
    settings.editorFont,
    dir,
    settings.customFont?.name,
  );
  const editorStyles: React.CSSProperties = {
    fontFamily: editorFontFamily,
    fontSize: `${settings.fontSize}px`,
    lineHeight: settings.lineSpacing,
    whiteSpace: 'pre-wrap',
    wordWrap: 'break-word',
  };

  const currentTypos = language === 'de' ? TYPOS_DE : TYPOS_EN;

  // QNBS-v3: PR-C2 — live LanguageTool spell/grammar check feeding the existing overlay. Active only
  // when the integration is enabled + the locale is LT-supported (lt.available); otherwise the overlay
  // falls back to the static TYPOS map below. Debounced so typing stays smooth; the service caches by
  // text hash + degrades silently offline.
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

  // QNBS-v3: map single-word LanguageTool matches to their start offset so the word-token overlay can
  // underline them precisely (multi-word grammar matches are covered by the on-demand panel, PR-C1).
  const ltMatchByOffset = useMemo(() => {
    const map = new Map<number, LanguageToolMatch>();
    if (!ltAvailable) return map;
    for (const match of lt.matches) {
      if (/^[\wÀ-ſ']+$/.test(match.matchedText)) map.set(match.offset, match);
    }
    return map;
  }, [ltAvailable, lt.matches]);

  const handleSpellErrorClick = useCallback(
    (e: React.MouseEvent, word: string, ltMatch?: LanguageToolMatch) => {
      e.stopPropagation();
      if (ltMatch) {
        setSpellCheckPopover({
          x: e.clientX,
          y: e.clientY,
          word,
          message: ltMatch.message,
          replacements: ltMatch.replacements,
          match: ltMatch,
        });
        return;
      }
      const suggestion = currentTypos[word.toLowerCase()] || '';
      if (suggestion) {
        setSpellCheckPopover({ x: e.clientX, y: e.clientY, word, suggestion });
      }
    },
    [currentTypos],
  );

  const applyCorrection = () => {
    if (spellCheckPopover?.suggestion && activeSection) {
      const regex = new RegExp(`\\b${spellCheckPopover.word}\\b`);
      const newContent = activeSection.content.replace(regex, spellCheckPopover.suggestion);
      handleContentChange(activeSection.id, newContent);
      setSpellCheckPopover(null);
    }
  };

  // QNBS-v3: PR-C2 — apply a LanguageTool suggestion offset-safe via the PR-C1 hook (anchor-checked,
  // redux-undo-wrapped, then re-checks), so the inline popover and the panel share one apply path.
  const applyLtReplacement = (replacement: string) => {
    if (spellCheckPopover?.match && activeSectionId) {
      lt.applySuggestion(activeSectionId, spellCheckPopover.match, replacement);
      setSpellCheckPopover(null);
    }
  };

  useEffect(() => {
    const closePopover = () => setSpellCheckPopover(null);
    window.addEventListener('click', closePopover);
    return () => window.removeEventListener('click', closePopover);
  }, []);

  useEffect(() => {
    setSelectedMentionIndex(0);
  }, []);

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

  const renderedContent = useMemo(() => {
    if (!deferredContent) return '';

    const text = deferredContent;
    const characterMap = new Map(characters.map((c) => [c.name.toLowerCase(), c]));
    const worldMap = new Map(worlds.map((w) => [w.name.toLowerCase(), w]));
    // QNBS-v3 (#1348): only highlights become nodes; one node per word made React's insertion quadratic and froze large chapters.
    const parts: ReactNode[] = [];
    let lastIndex = 0;
    let highlights = 0;
    // QNBS-v3: keys count highlights, not offsets, so typing before a highlight does not remount every later one.
    const emit = (offset: number, length: number, node: (key: number) => ReactNode) => {
      if (offset > lastIndex) parts.push(text.substring(lastIndex, offset));
      parts.push(node(highlights++));
      lastIndex = offset + length;
    };
    const regex = /([@#][\w\s]+?)(?=[.,:;!?\s]|$)|(\b[\wÀ-ſ']+\b)/g;

    text.replace(regex, (match, mention, word, offset) => {
      if (mention) {
        const symbol = mention[0];
        const name = mention.substring(1).toLowerCase();
        let found = false;
        if (symbol === '@' && characterMap.has(name)) found = true;
        else if (symbol === '#' && worldMap.has(name)) found = true;

        if (found) {
          const className =
            symbol === '@'
              ? 'mention-pill mention-pill-character'
              : 'mention-pill mention-pill-world';
          emit(offset, match.length, (key) => (
            <span key={key} className={className}>
              {mention}
            </span>
          ));
        }
      } else if (word) {
        const lowerWord = word.toLowerCase();
        // QNBS-v3: PR-C2 — prefer a real LanguageTool match at this exact offset; only fall back to the
        // static TYPOS map when LanguageTool is not active (disabled or unsupported locale).
        const ltMatch = ltMatchByOffset.get(offset);
        const isLtFlagged = Boolean(ltMatch && ltMatch.matchedText === word);
        const matchForClick = isLtFlagged ? ltMatch : undefined;
        if (isLtFlagged || (!ltAvailable && Object.hasOwn(currentTypos, lowerWord))) {
          emit(offset, match.length, (key) => (
            // QNBS-v3: button replaces span[role=button] for native semantics; keyboard path derives position from bounding rect since no clientX/Y on KeyboardEvent.
            <button
              key={key}
              type="button"
              className="spell-error bg-transparent border-0 p-0 font-[inherit] text-[inherit]"
              onClick={(e) => handleSpellErrorClick(e, word, matchForClick)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  const rect = e.currentTarget.getBoundingClientRect();
                  const synthetic = {
                    clientX: rect.left,
                    clientY: rect.bottom,
                    stopPropagation: () => {},
                  } as React.MouseEvent;
                  handleSpellErrorClick(synthetic, word, matchForClick);
                }
              }}
            >
              {word}
            </button>
          ));
        }
      }

      return match;
    });

    if (lastIndex < text.length) parts.push(text.substring(lastIndex));
    // QNBS-v3: return the parts array directly — a single-child fragment is redundant (DeepSource
    // JS-0424); rendered elements carry keys, bare string segments don't need them.
    return parts;
  }, [
    deferredContent,
    characters,
    worlds,
    currentTypos,
    handleSpellErrorClick,
    ltMatchByOffset,
    ltAvailable,
  ]);

  // QNBS-v3 (#341): the real textarea and the visible highlight-overlay div below can scroll
  // independently (overlay is pointer-events-none, so this is one-directional: textarea → overlay
  // only). Declared before the early return below — hooks must run unconditionally.
  const highlightRef = useRef<HTMLDivElement>(null);
  const prevSectionIdRef = useRef(activeSection?.id);

  // QNBS-v3 (#344): resets both layers to the top on a section switch (stale offset from the previous section); otherwise re-applies the textarea's current scrollTop once deferredContent catches up, since a scroll during the useDeferredValue lag window can clamp the overlay's scrollTop against its then-shorter content.
  useEffect(() => {
    const sectionChanged = prevSectionIdRef.current !== activeSection?.id;
    prevSectionIdRef.current = activeSection?.id;
    if (sectionChanged) {
      if (editorRef.current) {
        editorRef.current.scrollTop = 0;
        editorRef.current.scrollLeft = 0;
      }
      if (highlightRef.current) {
        highlightRef.current.scrollTop = 0;
        highlightRef.current.scrollLeft = 0;
      }
    } else if (deferredContent && editorRef.current && highlightRef.current) {
      highlightRef.current.scrollTop = editorRef.current.scrollTop;
      highlightRef.current.scrollLeft = editorRef.current.scrollLeft;
    }
  }, [activeSection?.id, deferredContent, editorRef]);

  if (!activeSection) {
    return (
      <div className="flex h-full w-full items-center justify-center text-center text-[var(--sc-text-muted)] p-4">
        <p>{t('manuscript.select')}</p>
      </div>
    );
  }

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const mentionStyle: React.CSSProperties = isMobile
    ? {
        bottom: '0',
        left: '0',
        right: '0',
        width: '100%',
        maxHeight: '50vh',
        borderTop: '1px solid var(--sc-border-subtle)',
        borderRadius: '16px 16px 0 0',
      }
    : { top: mentionPosition?.top, left: mentionPosition?.left };

  const handleSelectionEvents = (e: React.SyntheticEvent<HTMLTextAreaElement>) => {
    handleContentChange(activeSection.id, e.currentTarget.value);
  };

  const handleTextareaScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    if (highlightRef.current) {
      highlightRef.current.scrollTop = e.currentTarget.scrollTop;
      highlightRef.current.scrollLeft = e.currentTarget.scrollLeft;
    }
  };

  return (
    <div className="relative h-full flex flex-col">
      <div
        className={`transition-all duration-500 ease-in-out px-4 sm:px-6 md:px-12 pt-6 pb-2 ${isFocusMode ? 'opacity-0 h-0 overflow-hidden py-0' : 'opacity-100'}`}
      >
        <DebouncedInput
          value={activeSection.title}
          onDebouncedChange={(val) => handleTitleChange(activeSection.id, val)}
          className="text-2xl sm:text-3xl font-bold bg-transparent border-0 px-0 h-auto text-[var(--sc-text-primary)] placeholder:text-[var(--sc-text-muted)] focus:ring-0"
          placeholder={t('manuscript.titlePlaceholder')}
        />
      </div>
      <div className="relative flex-grow">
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
          onScroll={handleTextareaScroll}
          className={`h-full w-full leading-relaxed resize-none p-4 sm:p-6 md:p-12 pt-2 bg-transparent border-0 focus:ring-0 flex-grow caret-[var(--sc-text-primary)] text-transparent max-w-3xl mx-auto selection:bg-[var(--sc-accent)]/30 ${isFocusMode ? 'max-w-4xl pt-12' : ''} ${settings.advancedEditor?.nativeSpellCheck ? 'relative z-[5]' : ''}`}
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
        <div
          ref={highlightRef}
          data-testid="manuscript-editor-mirror"
          dir={dir}
          className={`absolute inset-0 p-4 sm:p-6 md:p-12 pt-2 leading-relaxed pointer-events-none overflow-auto max-w-3xl mx-auto transition-all duration-500 ${isFocusMode ? 'max-w-4xl pt-12' : ''} ${isHighlightPending ? 'opacity-75' : 'opacity-100'}`}
          style={editorStyles}
          aria-hidden="true"
        >
          {renderedContent}
        </div>
        <DictationButton targetRef={editorRef} />
      </div>
      <EditorStatsBadge
        wordCount={activeSectionStats.wordCount}
        readTime={activeSectionStats.readTime}
      />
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
      {spellCheckPopover && (
        <div
          role="dialog"
          className="absolute z-50 bg-[var(--sc-surface-raised)] border border-[var(--sc-border-subtle)] shadow-xl rounded-md p-2 animate-in fade-in zoom-in-95"
          style={{
            // QNBS-v3: clamp left so popover stays on-screen on narrow mobile viewports.
            top: Math.min(spellCheckPopover.y + 10, window.innerHeight - 100),
            left: Math.max(8, Math.min(spellCheckPopover.x - 20, window.innerWidth - 180)),
          }}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          {spellCheckPopover.match ? (
            <>
              {/* QNBS-v3: PR-C2 — real LanguageTool finding: message + replacement chips. */}
              <p className="text-xs text-[var(--sc-text-secondary)] mb-1.5 px-2 max-w-[260px]">
                {spellCheckPopover.message}
              </p>
              {spellCheckPopover.replacements && spellCheckPopover.replacements.length > 0 ? (
                <ul className="space-y-0.5">
                  {spellCheckPopover.replacements.slice(0, 5).map((replacement) => (
                    <li key={replacement}>
                      <button
                        type="button"
                        onClick={() => applyLtReplacement(replacement)}
                        className="block w-full text-left px-3 py-2 min-h-[44px] rounded hover:bg-[var(--sc-accent)] hover:text-[var(--sc-text-on-accent)] text-[var(--sc-text-primary)] font-medium flex items-center"
                      >
                        {replacement}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[var(--sc-text-muted)] italic px-2 py-1">
                  {t('writer.grammar.noSuggestions')}
                </p>
              )}
            </>
          ) : (
            <>
              <p className="text-xs text-[var(--sc-text-muted)] mb-1 uppercase tracking-wide px-2">
                {t('manuscript.spellcheck.didYouMean')}
              </p>
              <button
                type="button"
                onClick={applyCorrection}
                className="block w-full text-left px-3 py-2 min-h-[44px] rounded hover:bg-[var(--sc-accent)] hover:text-[var(--sc-text-on-accent)] text-[var(--sc-text-primary)] font-medium flex items-center"
              >
                {spellCheckPopover.suggestion}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
});
ManuscriptEditor.displayName = 'ManuscriptEditor';

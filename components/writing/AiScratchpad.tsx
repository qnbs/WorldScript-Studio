// QNBS-v3: Extracted from WriterView.tsx to keep each file ≤350 lines per architecture rules
import type { FC } from 'react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Language } from '../../contexts/I18nContext';
import { useAnnounce } from '../../contexts/LiveRegionContext';
import { useWriterViewContext } from '../../contexts/WriterViewContext';
import { useTranslation } from '../../hooks/useTranslation';
import { useTTS } from '../../hooks/useTTS';
import { logger } from '../../services/logger';
import { Button } from '../ui/Button';
import { Card, CardContent, CardHeader } from '../ui/Card';
import { Spinner } from '../ui/Spinner';
import { Textarea } from '../ui/Textarea';

const TTS_LOCALE: Record<Language, string> = {
  de: 'de-DE',
  en: 'en-US',
  fr: 'fr-FR',
  es: 'es-ES',
  it: 'it-IT',
  ar: 'ar-SA',
  he: 'he-IL',
  // QNBS-v3: Phase 3 Beta — ja/zh/pt/el TTS locales
  ja: 'ja-JP',
  zh: 'zh-CN',
  pt: 'pt-BR',
  el: 'el-GR',
  // QNBS-v3: Phase X Beta — fi/sv/hu/is/eu/fa TTS locales (eu uses es-region voice fallback)
  fi: 'fi-FI',
  sv: 'sv-SE',
  hu: 'hu-HU',
  is: 'is-IS',
  eu: 'eu-ES',
  fa: 'fa-IR',
  // QNBS-v3: Tier-1 expansion (2026) — Russian + Korean TTS locales.
  ru: 'ru-RU',
  ko: 'ko-KR',
  // QNBS-v3: Vietnamese TTS locale (Beta, #1370).
  vi: 'vi-VN',
};

// QNBS-v3 (#1459): surface clipboard unavailability/rejection without logging manuscript text.
async function copyTextToClipboard(text: string): Promise<boolean> {
  const clipboard = navigator.clipboard;
  if (!clipboard?.writeText) {
    logger.warn('[AiScratchpad] Clipboard API unavailable');
    return false;
  }
  try {
    await clipboard.writeText(text);
    return true;
  } catch (err) {
    logger.warn('[AiScratchpad] Clipboard copy failed', {
      reason: err instanceof Error ? err.name : 'unknown',
    });
    return false;
  }
}

interface ScratchpadAcceptBarProps {
  activeTool: string;
  onAccept: (mode: 'insert' | 'replace') => void;
  t: (key: string) => string;
}

const INSERT_TOOLS = new Set(['continue', 'dialogue', 'brainstorm']);
const REPLACE_TOOLS = new Set(['improve', 'changeTone']);

const ScratchpadAcceptBar: FC<ScratchpadAcceptBarProps> = ({ activeTool, onAccept, t }) => {
  const canInsert = INSERT_TOOLS.has(activeTool);
  const canReplace = REPLACE_TOOLS.has(activeTool);
  return (
    <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--sc-border-subtle)]">
      {canInsert && (
        <Button
          onClick={() => onAccept('insert')}
          className="flex-1 min-h-touch touch-manipulation"
        >
          {t('writer.studio.result.insert')}
        </Button>
      )}
      {canReplace && (
        <Button
          onClick={() => onAccept('replace')}
          className="flex-1 min-h-touch touch-manipulation"
        >
          {t('writer.studio.result.replace')}
        </Button>
      )}
    </div>
  );
};

interface ScratchpadTtsButtonProps {
  isSpeaking: boolean;
  disabled: boolean;
  label: string;
  onClick: () => void;
}

const ScratchpadTtsButton: FC<ScratchpadTtsButtonProps> = ({
  isSpeaking,
  disabled,
  label,
  onClick,
}) => (
  <Button
    onClick={onClick}
    variant="ghost"
    size="sm"
    className="max-md:min-h-touch max-md:min-w-touch touch-manipulation"
    aria-label={label}
    disabled={disabled}
  >
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
      className="w-4 h-4"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d={
          isSpeaking
            ? 'M5.25 7.5A2.25 2.25 0 017.5 5.25h9a2.25 2.25 0 012.25 2.25v9a2.25 2.25 0 01-2.25 2.25h-9a2.25 2.25 0 01-2.25-2.25v-9z'
            : 'M19.114 5.636a9 9 0 010 12.728M16.463 8.288a5.25 5.25 0 010 7.424M6.75 8.25l4.72-4.72a.75.75 0 011.28.53v15.88a.75.75 0 01-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 012.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75z'
        }
      />
    </svg>
  </Button>
);

const AiScratchpad: FC = React.memo(() => {
  const { t, language } = useTranslation();
  const announce = useAnnounce();
  const [copyFailed, setCopyFailed] = useState(false);
  const {
    writerState,
    handleAccept,
    handleGenerate,
    handleNavigateHistory,
    handleUpdateScratchpad,
  } = useWriterViewContext();
  const { generationHistory, activeHistoryIndex, isLoading, activeTool } = writerState;
  const currentResult = generationHistory[activeHistoryIndex] || '';
  const { speak, stop, isSpeaking, isSupported: ttsSupported } = useTTS();
  const ttsLang = TTS_LOCALE[language] ?? 'en-US';

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const copyRequestIdRef = useRef(0);
  const prevResultRef = useRef(currentResult);
  useEffect(() => {
    if (isLoading && textareaRef.current) {
      textareaRef.current.scrollTop = textareaRef.current.scrollHeight;
    }
  }, [isLoading]);

  useEffect(() => {
    if (prevResultRef.current === currentResult) return;
    prevResultRef.current = currentResult;
    copyRequestIdRef.current += 1;
    setCopyFailed(false);
  }, [currentResult]);

  const handleCopy = useCallback(async () => {
    const attemptId = ++copyRequestIdRef.current;
    const ok = await copyTextToClipboard(currentResult);
    if (copyRequestIdRef.current !== attemptId) return;
    setCopyFailed(!ok);
    if (!ok) announce(t('writer.studio.result.copyFailed'), 'assertive');
  }, [announce, currentResult, t]);

  return (
    <div className="md:h-full flex flex-col max-md:flex-1 max-md:min-h-0">
      <Card className="md:h-full md:min-h-[400px] flex flex-col max-md:flex-1 max-md:min-h-0 border-0 sm:border">
        <CardHeader className="hidden md:block">
          <h2 className="text-xl font-semibold text-[var(--sc-text-primary)]">
            {t('writer.studio.result.title')}
          </h2>
        </CardHeader>
        <CardContent className="flex flex-col flex-grow min-h-0 p-3 sm:p-4 md:p-6 md:overflow-hidden">
          <div
            className="relative flex-grow mb-4 min-h-[12rem] sm:min-h-[16rem] md:min-h-0 overflow-hidden flex flex-col"
            aria-busy={isLoading}
          >
            <Textarea
              ref={textareaRef}
              value={currentResult}
              onChange={(e) => handleUpdateScratchpad(e.target.value)}
              className="flex-grow w-full resize-none whitespace-pre-wrap bg-[var(--glass-bg)] border-[var(--sc-border-subtle)] p-4 font-mono text-sm"
              placeholder={isLoading ? '' : t('writer.studio.result.placeholder')}
              disabled={isLoading}
            />
            {isLoading && currentResult === '' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-[var(--sc-text-muted)]">
                <Spinner className="mb-2" />
                <p className="text-sm animate-pulse motion-reduce:animate-none">
                  {t('common.loading')}
                </p>
              </div>
            )}
            <div aria-live="polite" aria-atomic="true" className="sr-only">
              {!isLoading && currentResult
                ? `${t('writer.studio.result.title')}: ${currentResult.slice(0, 200)}`
                : ''}
            </div>
          </div>

          <div className="flex flex-col gap-3 flex-shrink-0">
            {/* QNBS-v3 (#1459): keep 44px touch targets on mobile while keeping the 3-column desktop footer on a single compact row (>=24px WCAG 2.2 AA). */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Button
                  onClick={() => handleNavigateHistory('prev')}
                  disabled={activeHistoryIndex <= 0}
                  size="sm"
                  variant="ghost"
                  className="max-md:min-h-touch max-md:min-w-touch px-2 touch-manipulation"
                  aria-label={t('writer.studio.result.prev')}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={1.5}
                    stroke="currentColor"
                    className="w-4 h-4"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M15.75 19.5L8.25 12l7.5-7.5"
                    />
                  </svg>
                </Button>
                <span className="text-xs font-mono text-[var(--sc-text-muted)] whitespace-nowrap">
                  {generationHistory.length > 0 ? activeHistoryIndex + 1 : 0} /{' '}
                  {generationHistory.length}
                </span>
                <Button
                  onClick={() => handleNavigateHistory('next')}
                  disabled={activeHistoryIndex >= generationHistory.length - 1}
                  size="sm"
                  variant="ghost"
                  className="max-md:min-h-touch max-md:min-w-touch px-2 touch-manipulation"
                  aria-label={t('writer.studio.result.next')}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={1.5}
                    stroke="currentColor"
                    className="w-4 h-4"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M8.25 4.5l7.5 7.5-7.5 7.5"
                    />
                  </svg>
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {isLoading ? null : (
                  <Button
                    onClick={handleGenerate}
                    variant="secondary"
                    size="sm"
                    disabled={isLoading}
                    className="max-md:min-h-touch touch-manipulation"
                  >
                    {t('writer.studio.result.retry')}
                  </Button>
                )}
                {ttsSupported && (
                  <ScratchpadTtsButton
                    isSpeaking={isSpeaking}
                    disabled={!currentResult || isLoading}
                    label={isSpeaking ? t('writer.tts.stop') : t('writer.tts.start')}
                    onClick={() => (isSpeaking ? stop() : speak(currentResult, ttsLang))}
                  />
                )}
                <Button
                  onClick={() => {
                    void handleCopy();
                  }}
                  variant="ghost"
                  size="sm"
                  className="max-md:min-h-touch max-md:min-w-touch touch-manipulation"
                  aria-label={t('common.copyToClipboard')}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={1.5}
                    stroke="currentColor"
                    className="w-4 h-4"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 01-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 011.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 00-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 01-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 00-3.375-3.375h-1.5a1.125 1.125 0 01-1.125-1.125v-1.5a3.375 3.375 0 00-3.375-3.375H9.75"
                    />
                  </svg>
                </Button>
              </div>
            </div>
            {copyFailed && (
              <p role="alert" className="text-xs text-[var(--sc-danger-fg)]">
                {t('writer.studio.result.copyFailed')}
              </p>
            )}
            {currentResult && !isLoading && activeTool !== 'synopsis' && (
              <ScratchpadAcceptBar activeTool={activeTool} onAccept={handleAccept} t={t} />
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
});
AiScratchpad.displayName = 'AiScratchpad';

export { AiScratchpad };

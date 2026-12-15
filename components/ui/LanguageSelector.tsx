import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Language } from '../../contexts/I18nContext';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useTranslation } from '../../hooks/useTranslation';
import { LOCALES } from '../../i18n/locales';
import { AnchoredPopover } from './AnchoredPopover';
import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';
import { SHEET_MEDIA_QUERY, useSearchFocus, useSelectionPopup } from './useSelectionPopup';

// QNBS-v3: Language metadata derived from the SSOT registry (i18n/locales.ts) — no longer a parallel
// hand-maintained table. nativeName is the endonym (intentionally NOT localized so users always find
// their own language). The exonym label is resolved at render time via t('portal.language.names.<code>')
// to satisfy the no-hardcoded-user-facing-strings rule. flag is an emoji (non-translatable); isBeta is
// derived from the registry status. isBeta = the *beta* tier only, so the β badge distinguishes beta
// from near-production (ja/zh/pt/el show no β; the finer tier lives in the README + status dashboard).
const LANGUAGE_METADATA: Record<Language, { nativeName: string; flag: string; isBeta?: boolean }> =
  Object.fromEntries(
    LOCALES.map((l) => [
      l.code,
      {
        nativeName: l.nativeName,
        flag: l.flag,
        ...(l.status === 'beta' ? { isBeta: true } : {}),
      },
    ]),
  ) as Record<Language, { nativeName: string; flag: string; isBeta?: boolean }>;

type LanguageMeta = { nativeName: string; flag: string; isBeta?: boolean };
type Translate = (key: string) => string;

const ALL_LANGUAGES = Object.keys(LANGUAGE_METADATA) as Language[];
/** Width of the compact (header) variant's panel, aligned to the trigger's end edge. */
const COMPACT_PANEL_WIDTH = 256;

interface LanguageSelectorProps {
  value: Language;
  onChange: (language: Language) => void;
  /** Show as compact button (for header) or full dropdown (for settings) */
  variant?: 'compact' | 'full';
  /** Show search input inside dropdown (default true) */
  showSearch?: boolean;
  /** Optional className for styling */
  className?: string;
}

// QNBS-v3: search covers the localized exonym, the endonym and the code, so every user finds their language.
function filterLanguages(query: string, t: Translate): Language[] {
  const needle = query.toLowerCase().trim();
  if (!needle) return ALL_LANGUAGES;
  return ALL_LANGUAGES.filter((code) => {
    const meta = LANGUAGE_METADATA[code];
    return (
      t(`portal.language.names.${code}`).toLowerCase().includes(needle) ||
      meta.nativeName.toLowerCase().includes(needle) ||
      code.toLowerCase().includes(needle)
    );
  });
}

function BetaMark({ meta, as: Tag = 'span' }: { meta: LanguageMeta; as?: 'span' | 'sup' }) {
  if (!meta.isBeta) return null;
  return (
    <Tag className="text-[0.6em] opacity-70 px-1" aria-hidden="true">
      β
    </Tag>
  );
}

function Chevron({ isOpen }: { isOpen: boolean }) {
  return (
    <Icon
      name="chevron-down"
      size="sm"
      className={`text-[var(--sc-text-muted)] transition-transform duration-sc-fast ${isOpen ? 'rotate-180' : ''}`}
      aria-hidden
    />
  );
}

function TriggerContent({
  meta,
  compact,
  isOpen,
}: {
  meta: LanguageMeta;
  compact: boolean;
  isOpen: boolean;
}) {
  if (compact) {
    return (
      <>
        <span className="text-base" aria-hidden="true">
          {meta.flag}
        </span>
        <span className="hidden sm:inline">{meta.nativeName}</span>
        <BetaMark meta={meta} as="sup" />
        <Chevron isOpen={isOpen} />
      </>
    );
  }
  return (
    <>
      <span className="flex items-center gap-3">
        <span className="text-base" aria-hidden="true">
          {meta.flag}
        </span>
        <span className="font-medium">{meta.nativeName}</span>
        <BetaMark meta={meta} />
      </span>
      <Chevron isOpen={isOpen} />
    </>
  );
}

interface LanguageOptionProps {
  code: Language;
  isActive: boolean;
  rowClass: string;
  onSelect: (code: Language) => void;
  t: Translate;
}

function LanguageOption({ code, isActive, rowClass, onSelect, t }: LanguageOptionProps) {
  const meta = LANGUAGE_METADATA[code];
  return (
    <button
      type="button"
      onClick={() => onSelect(code)}
      role="option"
      aria-selected={isActive}
      className={`w-full flex items-center gap-3 text-left text-sm transition-colors ${rowClass} ${
        isActive
          ? 'bg-[var(--sc-accent-subtle)] text-[var(--sc-text-primary)]'
          : 'text-[var(--sc-text-secondary)] hover:bg-[var(--sc-surface-raised)]'
      } focus-visible:outline-none focus-visible:bg-[var(--sc-surface-raised)]`}
    >
      <span className="text-base" aria-hidden="true">
        {meta.flag}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block font-medium">{meta.nativeName}</span>
        <span className="block text-xs text-[var(--sc-text-muted)] truncate">
          {t(`portal.language.names.${code}`)}
        </span>
      </span>
      <BetaMark meta={meta} />
      {isActive && <Icon name="check" size="sm" className="text-[var(--sc-accent)]" aria-hidden />}
    </button>
  );
}

/** Row and field sizes: 44px rows and 16px input text in the sheet, the compact or full sizes otherwise. */
function panelSizes(sheetMode: boolean, compact: boolean) {
  if (sheetMode)
    return {
      row: 'min-h-11 px-4 py-3',
      input: 'px-3 py-2.5 text-base',
      search: 'sticky top-0 z-[1] -mx-5 px-5 pb-2 bg-[var(--sc-surface-raised)]',
      list: '-mx-5',
    };
  if (compact)
    return {
      row: 'px-3 py-2',
      input: 'px-2.5 py-1.5 text-sm',
      search: 'p-2 border-b border-[var(--sc-border-subtle)]',
      list: 'py-1',
    };
  return {
    row: 'px-4 py-2.5',
    input: 'px-3 py-2 text-sm',
    search: 'p-2 border-b border-[var(--sc-border-subtle)]',
    list: 'py-1',
  };
}

export const LanguageSelector = React.memo(
  ({
    value,
    onChange,
    variant = 'full',
    showSearch = true,
    className = '',
  }: LanguageSelectorProps) => {
    const { t } = useTranslation();
    const {
      isOpen,
      setIsOpen,
      closeAndRestoreFocus,
      containerRef,
      triggerRef,
      layerRef,
      focusSearchOnOpenRef,
      triggerHandlers,
    } = useSelectionPopup();
    // QNBS-v3 (#1397): phone-width layouts get a bottom sheet; wider ones a portalled, measured popover.
    const sheetMode = useMediaQuery(SHEET_MEDIA_QUERY);
    const isCompact = variant === 'compact';
    const [searchQuery, setSearchQuery] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);

    // QNBS-v3: Reset search whenever the list closes so reopening shows every language.
    useEffect(() => {
      if (!isOpen) setSearchQuery('');
    }, [isOpen]);

    // QNBS-v3 (#1393, #1397): never focus the search field after a touch open; the keyboard would cover the list.
    useSearchFocus({
      isOpen,
      enabled: showSearch,
      presentation: sheetMode ? 'sheet' : 'popover',
      focusSearchOnOpenRef,
      inputRef,
      triggerRef,
      containerRef,
      layerRef,
    });

    const filteredLanguages = useMemo(() => filterLanguages(searchQuery, t), [searchQuery, t]);

    const handleSelect = useCallback(
      (lang: Language) => {
        onChange(lang);
        setIsOpen(false);
        triggerRef.current?.focus();
      },
      [onChange, setIsOpen, triggerRef],
    );

    const currentMeta = LANGUAGE_METADATA[value];
    const sizes = panelSizes(sheetMode, isCompact);
    const groupLabel = t('portal.language.groupLabel');

    // QNBS-v3: the search field and the no-results status sit outside role="listbox", which may hold only options.
    const panelContent = (
      <>
        {showSearch && (
          <div className={sizes.search}>
            <input
              ref={inputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('portal.language.searchPlaceholder')}
              aria-label={t('portal.language.searchPlaceholder')}
              className={`w-full rounded-sc-md bg-[var(--sc-surface-overlay)] border border-[var(--sc-border-subtle)] text-[var(--sc-text-primary)] placeholder:text-[var(--sc-text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)] ${sizes.input}`}
            />
          </div>
        )}
        {filteredLanguages.length === 0 && (
          <p role="status" className="px-4 py-2 text-sm text-[var(--sc-text-muted)]">
            {t('common.noResults')}
          </p>
        )}
        <div role="listbox" aria-label={groupLabel} className={sizes.list}>
          {filteredLanguages.map((lang) => (
            <LanguageOption
              key={lang}
              code={lang}
              isActive={lang === value}
              rowClass={sizes.row}
              onSelect={handleSelect}
              t={t}
            />
          ))}
        </div>
      </>
    );

    // WCAG 2.5.3 (label in name): the accessible name must contain the visible language name.
    const triggerLabel = `${groupLabel}: ${currentMeta.nativeName}`;
    // QNBS-v3 (Visual Maturity DS-6, #1397): solid surface tokens like Select's trigger, replacing the glass background.
    const triggerClass = isCompact
      ? 'flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-sc-md'
      : 'flex items-center justify-between w-full px-4 py-2.5 text-sm rounded-sc-lg';

    return (
      <div className={`relative ${className}`} ref={containerRef}>
        <button
          ref={triggerRef}
          type="button"
          {...triggerHandlers}
          aria-haspopup={sheetMode ? 'dialog' : 'listbox'}
          aria-expanded={isOpen}
          aria-label={triggerLabel}
          className={`${triggerClass} bg-[var(--sc-surface-overlay)] hover:bg-[var(--sc-surface-raised)] border border-[var(--sc-border-subtle)] text-[var(--sc-text-primary)] transition-all duration-sc-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)] cursor-pointer`}
        >
          <TriggerContent meta={currentMeta} compact={isCompact} isOpen={isOpen} />
        </button>

        {isOpen && !sheetMode && (
          <AnchoredPopover
            triggerRef={triggerRef}
            layerRef={layerRef}
            panelWidth={isCompact ? COMPACT_PANEL_WIDTH : undefined}
          >
            {panelContent}
          </AnchoredPopover>
        )}
        {isOpen &&
          sheetMode &&
          createPortal(
            <div ref={layerRef}>
              <BottomSheet
                open
                onClose={closeAndRestoreFocus}
                title={groupLabel}
                height="full"
                initialFocus="sheet"
              >
                {panelContent}
              </BottomSheet>
            </div>,
            document.body,
          )}
      </div>
    );
  },
);
LanguageSelector.displayName = 'LanguageSelector';

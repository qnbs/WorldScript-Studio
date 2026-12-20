import React, { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { I18nContext } from '../../contexts/I18nContext';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { AnchoredPopover } from './AnchoredPopover';
import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';
import {
  SHEET_MEDIA_QUERY,
  shouldFocusSearchOnOpen,
  useSearchFocus,
  useSelectionPopup,
} from './useSelectionPopup';

// QNBS-v3 (#1397): re-exported so existing imports keep working; the shared popup hook owns them.
export { SHEET_MEDIA_QUERY, shouldFocusSearchOnOpen };

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectOptionGroup {
  label: string;
  options: SelectOption[];
}

interface SelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options?: SelectOption[];
  groups?: SelectOptionGroup[];
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  /** QNBS-v3: When true, renders a search input to filter options by label. */
  searchable?: boolean;
  searchPlaceholder?: string;
}

type OptionMatcher = (option: SelectOption) => boolean;

function createSearchMatcher(query: string): OptionMatcher {
  // QNBS-v3: Trim the query so leading/trailing whitespace doesn't produce a false "no results"
  // state — a whitespace-only query matches everything (no filter) rather than nothing.
  const needle = query.trim().toLowerCase();
  return (option) => option.label.toLowerCase().includes(needle);
}

function filterGroups(groups: SelectOptionGroup[] | undefined, matches: OptionMatcher) {
  return groups
    ?.map((g) => ({ ...g, options: g.options.filter(matches) }))
    .filter((g) => g.options.length > 0);
}

/**
 * The trigger's visible text: the selected option's label, otherwise the placeholder (also when
 * the selected label is empty). The trigger renders it and `controlNameOf` falls back to it, so
 * the two cannot name the control differently.
 */
export function visibleTextOf(names: {
  placeholder?: string | undefined;
  selectedLabel?: string | undefined;
}): string {
  return names.selectedLabel || names.placeholder || '';
}

/**
 * The control's accessible name, found the way assistive tech names the trigger: aria-label, then
 * an associated `<label for=id>`, then the trigger's visible text. The listbox and the mobile
 * sheet's dialog share it, so neither is announced without a name when a caller labels the
 * control externally, and neither contradicts what the trigger shows.
 */
export function controlNameOf(
  trigger: HTMLButtonElement | null,
  names: {
    ariaLabel?: string | undefined;
    placeholder?: string | undefined;
    selectedLabel?: string | undefined;
  },
): string {
  const labelText = Array.from(trigger?.labels ?? [], (label) => label.textContent?.trim() ?? '')
    .filter(Boolean)
    .join(' ');
  return names.ariaLabel || labelText || visibleTextOf(names);
}

function findSelectedLabel(
  options: SelectOption[] | undefined,
  groups: SelectOptionGroup[] | undefined,
  value: string,
): string | undefined {
  return (
    options?.find((o) => o.value === value)?.label ??
    groups?.flatMap((g) => g.options).find((o) => o.value === value)?.label
  );
}

function optionStateClass(isActive: boolean, isDisabled: boolean | undefined): string {
  if (isActive) return 'bg-[var(--sc-accent-subtle)] text-[var(--sc-text-primary)]';
  if (isDisabled) return 'text-[var(--sc-text-muted)] cursor-not-allowed opacity-50';
  return 'text-[var(--sc-text-secondary)] hover:bg-[var(--sc-surface-raised)]';
}

function findTargetOption(
  options: HTMLButtonElement[],
  key: string,
): HTMLButtonElement | undefined {
  if (key === 'Home') return options[0];
  if (key === 'End') return options[options.length - 1];
  const activeIdx = options.indexOf(document.activeElement as HTMLButtonElement);
  if (activeIdx >= 0) {
    const delta = key === 'ArrowDown' ? 1 : -1;
    return options[(activeIdx + delta + options.length) % options.length];
  }
  const selected = options.find((opt) => opt.getAttribute('aria-selected') === 'true');
  return selected ?? (key === 'ArrowUp' ? options[options.length - 1] : options[0]);
}

function moveOptionFocus(layer: HTMLElement | null, key: string): boolean {
  if (!layer) return false;
  const options = Array.from(
    layer.querySelectorAll<HTMLButtonElement>('[role="option"]:not([disabled])'),
  );
  const target = findTargetOption(options, key);
  target?.focus();
  return target !== undefined;
}

interface SelectSearchFieldProps {
  inputRef: React.RefObject<HTMLInputElement | null>;
  sheetMode: boolean;
  value: string;
  onChange: (value: string) => void;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  placeholder: string;
  label: string;
}

function SelectSearchField({
  inputRef,
  sheetMode,
  value,
  onChange,
  onKeyDown,
  placeholder,
  label,
}: SelectSearchFieldProps) {
  return (
    <div
      className={
        sheetMode
          ? 'sticky top-0 z-[1] -mx-5 px-5 pb-2 bg-[var(--sc-surface-raised)]'
          : 'px-3 pt-3 pb-1'
      }
    >
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label={label}
        // QNBS-v3 (#1397): 16px text in the sheet; iOS zooms the page into smaller focused inputs.
        className={`w-full rounded-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-overlay)] text-[var(--sc-text-primary)] placeholder:text-[var(--sc-text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)] ${
          sheetMode ? 'px-3 py-2.5 text-base' : 'px-3 py-1.5 text-sm'
        }`}
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  );
}

function useFilteredOptions(
  options: SelectOption[] | undefined,
  groups: SelectOptionGroup[] | undefined,
  searchQuery: string | null,
) {
  const matcher = useMemo(
    () => (searchQuery?.trim() ? createSearchMatcher(searchQuery) : null),
    [searchQuery],
  );
  const filteredOptions = useMemo(
    () => (matcher ? options?.filter(matcher) : options),
    [options, matcher],
  );
  const filteredGroups = useMemo(
    () => (matcher ? filterGroups(groups, matcher) : groups),
    [groups, matcher],
  );
  const hasResults = (filteredOptions?.length ?? 0) > 0 || (filteredGroups?.length ?? 0) > 0;
  return { filteredOptions, filteredGroups, hasResults };
}

interface SelectOptionRowProps {
  option: SelectOption;
  isActive: boolean;
  touchSized: boolean;
  groupHeadingId?: string | undefined;
  onSelect: (option: SelectOption) => void;
}

function SelectOptionRow({
  option,
  isActive,
  touchSized,
  groupHeadingId,
  onSelect,
}: SelectOptionRowProps) {
  // QNBS-v3 (#1397): 44px rows in the sheet (touch target), compact rows in the popover.
  const rowSize = touchSized ? 'min-h-11 py-3' : 'py-2';
  return (
    <button
      type="button"
      onClick={() => onSelect(option)}
      role="option"
      aria-selected={isActive}
      aria-describedby={groupHeadingId}
      disabled={option.disabled}
      className={`w-full flex items-center justify-between px-4 ${rowSize} text-left text-sm transition-colors ${optionStateClass(
        isActive,
        option.disabled,
      )} focus-visible:outline-none focus-visible:bg-[var(--sc-surface-raised)]`}
    >
      <span>{option.label}</span>
      {isActive && (
        <Icon
          name="check"
          size="sm"
          className="text-[var(--sc-accent)] flex-shrink-0"
          aria-hidden
        />
      )}
    </button>
  );
}

function SelectTriggerContent({
  selectedLabel,
  placeholder,
  isOpen,
}: {
  selectedLabel: string | undefined;
  placeholder: string | undefined;
  isOpen: boolean;
}) {
  return (
    <>
      <span className={selectedLabel ? '' : 'text-[var(--sc-text-muted)]'}>
        {visibleTextOf({ selectedLabel, placeholder })}
      </span>
      <Icon
        name="chevron-down"
        size="sm"
        className={`text-[var(--sc-text-muted)] transition-transform duration-sc-fast flex-shrink-0 ${isOpen ? 'rotate-180' : ''}`}
        aria-hidden
      />
    </>
  );
}

export const Select = React.memo(
  ({
    id,
    value,
    onChange,
    options,
    groups,
    placeholder,
    ariaLabel,
    disabled,
    className = '',
    searchable = false,
    searchPlaceholder,
  }: SelectProps) => {
    // QNBS-v3: Graceful fallback when rendered outside an I18nProvider (e.g. isolated unit tests).
    const i18n = useContext(I18nContext);
    const t = i18n?.t ?? ((key: string) => key);
    const {
      isOpen,
      setIsOpen,
      closeAndRestoreFocus,
      containerRef,
      triggerRef,
      layerRef,
      focusSearchOnOpenRef,
      openedByKeyboardRef,
      triggerHandlers,
    } = useSelectionPopup();
    // QNBS-v3 (#1397): on phone-width layouts a searchable list opens as a bottom sheet (width only, no UA/pointer sniffing).
    const isNarrowViewport = useMediaQuery(SHEET_MEDIA_QUERY);
    const sheetMode = searchable && isNarrowViewport;
    const [searchQuery, setSearchQuery] = useState('');
    const searchInputRef = useRef<HTMLInputElement>(null);
    const pendingOptionFocusRef = useRef<'ArrowDown' | 'ArrowUp' | null>(null);
    const groupIdBase = useId();
    const listboxId = useId();

    // QNBS-v3: Reset search on close; on keyboard open of a non-searchable popover move focus directly into the portalled options (#1414).
    useEffect(() => {
      if (!isOpen) {
        setSearchQuery('');
        pendingOptionFocusRef.current = null;
        openedByKeyboardRef.current = false;
        return;
      }
      const key =
        pendingOptionFocusRef.current ??
        (!searchable && openedByKeyboardRef.current ? 'ArrowDown' : null);
      if (key) {
        moveOptionFocus(layerRef.current, key);
        pendingOptionFocusRef.current = null;
        openedByKeyboardRef.current = false;
      }
    }, [isOpen, layerRef, openedByKeyboardRef, searchable]);

    // QNBS-v3: focus the search input on open only for keyboard or mouse opens (#1393); see shouldFocusSearchOnOpen.
    useSearchFocus({
      isOpen,
      enabled: searchable,
      presentation: sheetMode ? 'sheet' : 'popover',
      focusSearchOnOpenRef,
      inputRef: searchInputRef,
      triggerRef,
      containerRef,
      layerRef,
    });

    const { filteredOptions, filteredGroups, hasResults } = useFilteredOptions(
      options,
      groups,
      searchable ? searchQuery : null,
    );

    const selectedLabel = findSelectedLabel(options, groups, value);
    // The panel renders only once open, when the trigger (and its <label>s) already exists.
    const controlName = controlNameOf(triggerRef.current, {
      ariaLabel,
      placeholder,
      selectedLabel,
    });

    const handleSelect = useCallback(
      (opt: SelectOption) => {
        if (opt.disabled) return;
        onChange(opt.value);
        setIsOpen(false);
        setSearchQuery('');
        triggerRef.current?.focus();
      },
      [onChange, setIsOpen, triggerRef],
    );

    const renderOption = (opt: SelectOption, groupHeadingId?: string) => (
      <SelectOptionRow
        key={opt.value}
        option={opt}
        isActive={opt.value === value}
        touchSized={sheetMode}
        groupHeadingId={groupHeadingId}
        onSelect={handleSelect}
      />
    );

    const handleTriggerKeyDown = useCallback(
      (event: React.KeyboardEvent<HTMLButtonElement>) => {
        triggerHandlers.onKeyDown();
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          if (!isOpen) {
            focusSearchOnOpenRef.current = false;
            pendingOptionFocusRef.current = event.key;
            setIsOpen(true);
          } else {
            moveOptionFocus(layerRef.current, event.key);
          }
        } else if (isOpen && (event.key === 'Home' || event.key === 'End')) {
          event.preventDefault();
          moveOptionFocus(layerRef.current, event.key);
        }
      },
      [focusSearchOnOpenRef, isOpen, layerRef, setIsOpen, triggerHandlers],
    );

    const handleSearchKeyDown = useCallback(
      (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (
          (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
          moveOptionFocus(layerRef.current, event.key)
        ) {
          event.preventDefault();
        }
      },
      [layerRef],
    );

    const handleListboxKeyDown = useCallback(
      (event: React.KeyboardEvent<HTMLDivElement>) => {
        if (
          (event.key === 'ArrowDown' ||
            event.key === 'ArrowUp' ||
            event.key === 'Home' ||
            event.key === 'End') &&
          moveOptionFocus(layerRef.current, event.key)
        ) {
          event.preventDefault();
        }
      },
      [layerRef],
    );

    // QNBS-v3: the search field and the no-results status sit outside role="listbox", which may hold only options and groups.
    const panelContent = (
      <>
        {searchable && (
          <SelectSearchField
            inputRef={searchInputRef}
            sheetMode={sheetMode}
            value={searchQuery}
            onChange={setSearchQuery}
            onKeyDown={handleSearchKeyDown}
            placeholder={searchPlaceholder ?? t('common.search')}
            label={t('common.search')}
          />
        )}
        {!hasResults && searchable && (
          <p role="status" className="px-4 py-2 text-sm text-[var(--sc-text-muted)]">
            {t('common.noResults')}
          </p>
        )}
        <div
          id={listboxId}
          role="listbox"
          aria-label={controlName || undefined}
          onKeyDown={handleListboxKeyDown}
          className={sheetMode ? '-mx-5' : 'py-1'}
        >
          {filteredOptions?.map((opt) => renderOption(opt))}
          {filteredGroups?.map((group, index) => {
            const headingId = `${groupIdBase}-${index}`;
            return (
              <React.Fragment key={group.label}>
                <div
                  id={headingId}
                  role="presentation"
                  className="px-4 py-1.5 text-xs font-semibold text-[var(--sc-text-muted)] uppercase tracking-wide"
                >
                  {group.label}
                </div>
                {group.options.map((opt) => renderOption(opt, headingId))}
              </React.Fragment>
            );
          })}
        </div>
      </>
    );

    return (
      <div className={`relative ${className}`} ref={containerRef}>
        <button
          ref={triggerRef}
          id={id}
          type="button"
          disabled={disabled}
          {...triggerHandlers}
          onKeyDown={handleTriggerKeyDown}
          aria-haspopup={sheetMode ? 'dialog' : 'listbox'}
          aria-expanded={isOpen}
          aria-controls={isOpen ? listboxId : undefined}
          aria-label={ariaLabel}
          // QNBS-v3 (Visual Maturity #B, DS-6): a solid surface token replaces the glass background, matching Input/Textarea's default — the open dropdown panel below already uses a solid surface.
          className="flex items-center justify-between w-full px-4 py-2.5 text-sm rounded-sc-lg bg-[var(--sc-surface-overlay)] hover:bg-[var(--sc-surface-raised)] border border-[var(--sc-border-subtle)] text-[var(--sc-text-primary)] transition-all duration-sc-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <SelectTriggerContent
            selectedLabel={selectedLabel}
            placeholder={placeholder}
            isOpen={isOpen}
          />
        </button>

        {isOpen && !sheetMode && (
          // QNBS-v3 (#1414, #1397): portal to <body> on the popover layer so transformed/animated/overflow ancestors (e.g. ExportView's .animate-in accordion) never trap or clip the dropdown behind sibling controls.
          <AnchoredPopover triggerRef={triggerRef} layerRef={layerRef}>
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
                title={controlName}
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
Select.displayName = 'Select';

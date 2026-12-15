import React, {
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { I18nContext } from '../../contexts/I18nContext';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';
import { usePopoverPlacement } from './selectPlacement';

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

/** Whether `node` is inside the control: its own container or its portalled sheet layer. */
function isInControl(
  node: Node | null,
  ...roots: ReadonlyArray<{ current: HTMLElement | null }>
): boolean {
  return node !== null && roots.some((root) => root.current?.contains(node) === true);
}

function useSelectDropdown() {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // QNBS-v3 (#1397): the mobile sheet is portalled to <body>, outside containerRef.
  const sheetLayerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (!isInControl(event.target as Node, containerRef, sheetLayerRef)) setIsOpen(false);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // In a browser React commits this close before the sheet's own Escape listener runs, and the
      // unmounted sheet's listener never restores focus, so this one must.
      // QNBS-v3: focus inside the panel (or the portalled sheet) would be lost on unmount; hand it back to the trigger.
      if (isInControl(document.activeElement, containerRef, sheetLayerRef))
        triggerRef.current?.focus();
      setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  return { isOpen, setIsOpen, containerRef, triggerRef, sheetLayerRef };
}

/** Viewports narrower than `md`, where the mobile tab bar shows: a searchable list opens as a sheet. */
export const SHEET_MEDIA_QUERY = '(max-width: 767px)';

/**
 * Whether opening the list should move focus into its search field. Keyboard activation (a click
 * with `detail === 0`) and a mouse expect to type; a touch or pen tap is browsing, and focusing an
 * editable field there summons the on-screen keyboard over the list (#1393). Unknown pointer types
 * get no implicit focus; the search field is always one tap or Tab away.
 */
export function shouldFocusSearchOnOpen(clickDetail: number, pointerType: string | null): boolean {
  if (clickDetail === 0) return true;
  return pointerType === 'mouse';
}

type FocusZone = 'search' | 'control' | 'outside';
type ElementRef<T extends HTMLElement = HTMLElement> = { current: T | null };

/**
 * Focuses the search field after an open that expects typing (shouldFocusSearchOnOpen), and keeps
 * focus meaningful when the open list switches presentation (sheet and popover, e.g. a phone
 * rotated past the breakpoint) and the focused surface unmounts: a focused search field moves to
 * its replacement; other focus inside the control (the sheet itself after a touch open, an option)
 * returns to the trigger, the control's focus home, when the popover takes over, and the sheet
 * focuses itself when it takes over. Search is never focused unless it was, so a touch open never
 * gains the keyboard.
 */
interface SearchFocusOptions {
  isOpen: boolean;
  enabled: boolean;
  /** Which surface shows the list; a change while open is a presentation switch. */
  presentation: 'sheet' | 'popover';
  focusSearchOnOpenRef: { current: boolean };
  inputRef: ElementRef<HTMLInputElement>;
  triggerRef: ElementRef;
  /** The control's own container and its portalled layer: focus there belongs to the control. */
  containerRef: ElementRef;
  layerRef: ElementRef;
}

function focusZoneOf(target: EventTarget | null, options: SearchFocusOptions): FocusZone {
  if (target === options.inputRef.current) return 'search';
  const node = target instanceof Node ? target : null;
  const owners = [options.containerRef.current, options.layerRef.current];
  return node && owners.some((owner) => owner?.contains(node)) ? 'control' : 'outside';
}

function restoreFocusAfterSwitch(zone: FocusZone, options: SearchFocusOptions) {
  if (zone === 'search') options.inputRef.current?.focus();
  else if (zone === 'control' && options.presentation === 'popover')
    options.triggerRef.current?.focus();
}

/**
 * Tracks which zone holds focus: focusin, a blur to a non-focusable area (focusout only), and the
 * focus loss when the list closes (its panel unmounts without any focus event).
 */
function useFocusZone(optionsRef: { current: SearchFocusOptions }, isOpen: boolean) {
  const focusZoneRef = useRef<FocusZone>('outside');
  const resync = useCallback(() => {
    focusZoneRef.current = focusZoneOf(document.activeElement, optionsRef.current);
  }, [optionsRef]);

  useEffect(() => {
    const track = (event: FocusEvent) => {
      focusZoneRef.current = focusZoneOf(event.target, optionsRef.current);
    };
    // Some browsers also blur a field as it is removed; deferring past the commit lets a switch
    // record its zone first, and a target that is gone by then was unmounted, not left by the user.
    const trackBlur = (event: FocusEvent) => {
      const target = event.target as Node | null;
      if (event.relatedTarget === null) queueMicrotask(() => target?.isConnected && resync());
    };
    document.addEventListener('focusin', track);
    document.addEventListener('focusout', trackBlur);
    return () => {
      document.removeEventListener('focusin', track);
      document.removeEventListener('focusout', trackBlur);
    };
  }, [optionsRef, resync]);

  useEffect(() => {
    if (!isOpen) resync();
  }, [isOpen, resync]);

  return focusZoneRef;
}

function useSearchFocus(options: SearchFocusOptions) {
  const { isOpen, enabled, presentation, focusSearchOnOpenRef, inputRef } = options;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const focusZoneRef = useFocusZone(optionsRef, isOpen);
  const zoneAtSwitchRef = useRef<FocusZone>('outside');
  const layoutPresentationRef = useRef(presentation);
  const effectPresentationRef = useRef(presentation);

  // Layout phase: the unmounted surface fired no focus event, and a newly mounted sheet has not
  // focused itself yet, so this still records where focus was before the switch.
  useLayoutEffect(() => {
    if (layoutPresentationRef.current === presentation) return;
    layoutPresentationRef.current = presentation;
    zoneAtSwitchRef.current = focusZoneRef.current;
  }, [presentation, focusZoneRef]);

  useEffect(() => {
    const switched = effectPresentationRef.current !== presentation;
    effectPresentationRef.current = presentation;
    if (!(isOpen && enabled)) return;
    if (switched) restoreFocusAfterSwitch(zoneAtSwitchRef.current, optionsRef.current);
    else if (focusSearchOnOpenRef.current) inputRef.current?.focus();
  }, [isOpen, enabled, presentation, focusSearchOnOpenRef, inputRef]);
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
 * The control's accessible name, found the way assistive tech names the trigger: aria-label, then
 * an associated `<label for=id>`, then visible text. The listbox and the mobile sheet's dialog
 * share it, so neither is announced without a name when a caller labels the control externally.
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
  return names.ariaLabel || labelText || names.placeholder || names.selectedLabel || '';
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

interface SelectSearchFieldProps {
  inputRef: React.RefObject<HTMLInputElement | null>;
  sheetMode: boolean;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
}

function SelectSearchField({
  inputRef,
  sheetMode,
  value,
  onChange,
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
        {selectedLabel ?? placeholder ?? ''}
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
    const { isOpen, setIsOpen, containerRef, triggerRef, sheetLayerRef } = useSelectDropdown();
    // QNBS-v3 (#1397): on phone-width layouts a searchable list opens as a bottom sheet (width only, no UA/pointer sniffing).
    const isNarrowViewport = useMediaQuery(SHEET_MEDIA_QUERY);
    const sheetMode = searchable && isNarrowViewport;
    const placement = usePopoverPlacement(isOpen && !sheetMode, triggerRef);
    const [searchQuery, setSearchQuery] = useState('');
    const searchInputRef = useRef<HTMLInputElement>(null);
    const lastPointerTypeRef = useRef<string | null>(null);
    const groupIdBase = useId();
    const focusSearchOnOpenRef = useRef(false);

    // QNBS-v3: Reset search whenever the dropdown closes so reopening shows the full list.
    useEffect(() => {
      if (!isOpen) setSearchQuery('');
    }, [isOpen]);

    // QNBS-v3: focus the search input on open only for keyboard or mouse opens (#1393); see shouldFocusSearchOnOpen.
    useSearchFocus({
      isOpen,
      enabled: searchable,
      presentation: sheetMode ? 'sheet' : 'popover',
      focusSearchOnOpenRef,
      inputRef: searchInputRef,
      triggerRef,
      containerRef,
      layerRef: sheetLayerRef,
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

    const closeAndRestoreFocus = useCallback(() => {
      setIsOpen(false);
      triggerRef.current?.focus();
    }, [setIsOpen, triggerRef]);

    const handleTriggerClick = (event: React.MouseEvent<HTMLButtonElement>) => {
      focusSearchOnOpenRef.current = shouldFocusSearchOnOpen(
        event.detail,
        lastPointerTypeRef.current,
      );
      lastPointerTypeRef.current = null;
      setIsOpen(!isOpen);
    };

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

    // QNBS-v3: the search field and the no-results status sit outside role="listbox", which may hold only options and groups.
    const panelContent = (
      <>
        {searchable && (
          <SelectSearchField
            inputRef={searchInputRef}
            sheetMode={sheetMode}
            value={searchQuery}
            onChange={setSearchQuery}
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
          role="listbox"
          aria-label={controlName || undefined}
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
          onPointerDown={(event) => {
            lastPointerTypeRef.current = event.pointerType;
          }}
          onKeyDown={() => {
            lastPointerTypeRef.current = null;
          }}
          onClick={handleTriggerClick}
          aria-haspopup={sheetMode ? 'dialog' : 'listbox'}
          aria-expanded={isOpen}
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
          <div
            // QNBS-v3 (#1397): opens on the side with room and never grows past the usable viewport.
            style={{ maxHeight: placement.maxHeight }}
            className={`absolute start-0 w-full overflow-y-auto rounded-sc-lg border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-base)] shadow-[var(--sc-shadow-xl)] z-[var(--sc-z-sticky)] ${
              placement.side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2'
            }`}
          >
            {panelContent}
          </div>
        )}
        {isOpen &&
          sheetMode &&
          createPortal(
            <div ref={sheetLayerRef}>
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

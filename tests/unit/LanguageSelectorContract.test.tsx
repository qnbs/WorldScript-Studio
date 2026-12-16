/**
 * #1397 slice 2: the language selector follows the shared selection contract. A touch open never
 * focuses the search field (the #1393 defect class, here on the welcome screen); phones get a
 * bottom sheet; wider screens a measured popover portalled to <body> on the popover layer; focus
 * returns to the trigger; the search field sits outside the listbox with its own name.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LanguageSelector } from '../../components/ui/LanguageSelector';
import { SHEET_MEDIA_QUERY } from '../../components/ui/useSelectionPopup';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k, language: 'en', setLanguage: vi.fn() }),
}));

const originalMatchMedia = window.matchMedia;

function setNarrowViewport(narrow: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: narrow && query === SHEET_MEDIA_QUERY,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

function renderSelector(onChange = vi.fn()) {
  render(<LanguageSelector value="en" onChange={onChange} />);
  return {
    onChange,
    trigger: screen.getByRole('button', { name: /portal\.language\.groupLabel/ }),
  };
}

/** A real tap: pointerdown with the given pointer type, then a click with detail 1. */
function tap(element: HTMLElement, pointerType: 'touch' | 'pen' | 'mouse') {
  fireEvent.pointerDown(element, { pointerType });
  fireEvent.click(element, { detail: 1 });
}

const searchField = () =>
  screen.getByRole('searchbox', { name: 'portal.language.searchPlaceholder' });

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

describe('LanguageSelector focus on open', () => {
  it.each(['touch', 'pen'] as const)(
    'does not focus the search field after a %s open',
    (pointerType) => {
      const { trigger } = renderSelector();
      tap(trigger, pointerType);
      expect(screen.getByRole('listbox')).toBeTruthy();
      expect(document.activeElement).not.toBe(searchField());
    },
  );

  it('focuses the search field after a mouse open and after a keyboard open', async () => {
    const { trigger } = renderSelector();
    tap(trigger, 'mouse');
    expect(document.activeElement).toBe(searchField());

    tap(trigger, 'mouse'); // close
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    expect(document.activeElement).toBe(searchField());
  });
});

describe('LanguageSelector popover (wide screens)', () => {
  it('portals the panel to <body> on the popover layer, outside the trigger container', () => {
    const { trigger } = renderSelector();
    tap(trigger, 'mouse');
    const listbox = screen.getByRole('listbox');
    const layer = listbox.closest('[data-placement]') as HTMLElement;
    expect(layer.parentElement).toBe(document.body);
    expect(layer.className).toContain('z-[var(--sc-z-popover)]');
    expect(layer.className).not.toContain('z-[10000]');
    expect(layer.style.position).toBe('fixed');
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox');
  });

  it('keeps the search field and the empty status outside the listbox, with an accessible name', async () => {
    const { trigger } = renderSelector();
    tap(trigger, 'mouse');
    expect(within(screen.getByRole('listbox')).queryByRole('searchbox')).toBeNull();
    await userEvent.type(searchField(), 'zz-no-language');
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByRole('status').textContent).toBe('common.noResults');
  });

  it('returns focus to the trigger after a selection and after Escape', async () => {
    const { trigger, onChange } = renderSelector();
    tap(trigger, 'mouse');
    await userEvent.click(screen.getByRole('option', { name: /Deutsch/ }));
    expect(onChange).toHaveBeenCalledWith('de');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    tap(trigger, 'mouse');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('treats a tap inside the portalled panel as inside the control', () => {
    const { trigger } = renderSelector();
    tap(trigger, 'mouse');
    fireEvent.touchStart(screen.getByRole('option', { name: /Deutsch/ }));
    expect(screen.getByRole('listbox')).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});

describe('LanguageSelector sheet (phone widths)', () => {
  it('opens a dialog sheet with touch-sized rows and no implicit search focus', () => {
    setNarrowViewport(true);
    const { trigger } = renderSelector();
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    tap(trigger, 'touch');
    const dialog = screen.getByRole('dialog');
    const listbox = within(dialog).getByRole('listbox');
    expect(within(listbox).getAllByRole('option')[0]?.className).toContain('min-h-11');
    expect(document.activeElement).not.toBe(searchField());
  });

  it('returns focus to the trigger when the sheet closes with Escape', async () => {
    setNarrowViewport(true);
    const { trigger } = renderSelector();
    tap(trigger, 'touch');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

/** A matchMedia whose breakpoint can be crossed while mounted; starts narrow, like a phone. */
function rotatableViewport() {
  let narrow = true;
  const listeners = new Set<() => void>();
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    get matches() {
      return narrow && query === SHEET_MEDIA_QUERY;
    },
    media: query,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  }));
  return (next: boolean) => {
    narrow = next;
    act(() => {
      for (const fn of listeners) fn();
    });
  };
}

describe('LanguageSelector across a rotation while open', () => {
  it('returns focus to the trigger across a rotation when there is no search field', () => {
    const rotate = rotatableViewport();
    render(<LanguageSelector value="en" onChange={vi.fn()} showSearch={false} />);
    const trigger = screen.getByRole('button', { name: /portal\.language\.groupLabel/ });
    tap(trigger, 'touch');
    expect(screen.getByRole('dialog')).toHaveFocus();
    rotate(false);
    expect(screen.getByRole('listbox')).toBeTruthy();
    // Settings renders the selector without search; the focused sheet unmounts all the same.
    expect(trigger).toHaveFocus();
  });

  it('keeps search focus across a rotation, and returns non-search focus to the trigger', () => {
    const rotate = rotatableViewport();
    const { trigger } = renderSelector();
    tap(trigger, 'touch');
    rotate(false);
    expect(searchField()).not.toHaveFocus();
    // The touch-opened sheet held focus; it must return to the trigger, not fall to <body>.
    expect(trigger).toHaveFocus();

    rotate(true);
    act(() => searchField().focus());
    rotate(false);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(searchField()).toHaveFocus();
  });
});

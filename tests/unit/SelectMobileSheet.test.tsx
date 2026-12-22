/**
 * #1397: on narrow viewports a searchable Select opens as a bottom sheet; elsewhere the popover
 * opens on the side with room. Touch opens still never focus the search field (#1393).
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { controlNameOf, Select, SHEET_MEDIA_QUERY } from '../../components/ui/Select';

const MODELS = Array.from({ length: 30 }, (_, i) => ({
  value: `m-${i}`,
  label: `Model ${String(i).padStart(2, '0')}`,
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

function renderPicker(props: Partial<React.ComponentProps<typeof Select>> = {}) {
  const onChange = vi.fn();
  render(
    <Select
      value="m-0"
      onChange={onChange}
      options={MODELS}
      ariaLabel="Model"
      searchable
      {...props}
    />,
  );
  return { onChange, trigger: screen.getByRole('button', { name: 'Model' }) };
}

const tapOpen = (trigger: HTMLElement) => {
  fireEvent.pointerDown(trigger, { pointerType: 'touch' });
  fireEvent.click(trigger, { detail: 1 });
};

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

/** A matchMedia whose breakpoint can be crossed while mounted, like rotating a phone. */
function controllableViewport(narrow: boolean) {
  let isNarrow = narrow;
  const listeners = new Set<() => void>();
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    get matches() {
      return isNarrow && query === SHEET_MEDIA_QUERY;
    },
    media: query,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  }));
  return (next: boolean) => {
    isNarrow = next;
    act(() => {
      for (const fn of listeners) fn();
    });
  };
}

describe('Select across a presentation change while open (#1397)', () => {
  it('keeps search focus when the sheet becomes a popover and back', () => {
    const setNarrow = controllableViewport(true);
    const { trigger } = renderPicker();
    tapOpen(trigger);
    act(() => within(screen.getByRole('dialog')).getByRole('searchbox').focus());

    setNarrow(false);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('searchbox')).toHaveFocus();

    setNarrow(true);
    expect(within(screen.getByRole('dialog')).getByRole('searchbox')).toHaveFocus();
  });

  it('returns focus from a touch-opened sheet to the trigger, never to search, when the popover takes over', () => {
    const setNarrow = controllableViewport(true);
    const { trigger } = renderPicker();
    tapOpen(trigger);
    expect(screen.getByRole('dialog')).toHaveFocus();

    setNarrow(false);
    expect(screen.getByRole('listbox')).toBeTruthy();
    expect(screen.getByRole('searchbox')).not.toHaveFocus();
    // The sheet that held focus is gone; focus must not fall back to <body>.
    expect(trigger).toHaveFocus();
  });

  it('lets the sheet take focus when it replaces a popover whose option was focused', () => {
    const setNarrow = controllableViewport(false);
    const { trigger } = renderPicker();
    fireEvent.pointerDown(trigger, { pointerType: 'mouse' });
    fireEvent.click(trigger, { detail: 1 });
    act(() => screen.getAllByRole('option')[2]?.focus());

    setNarrow(true);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveFocus();
    expect(within(dialog).getByRole('searchbox')).not.toHaveFocus();
  });

  it("does not carry a closed list's search focus into a later switch", () => {
    const setNarrow = controllableViewport(false);
    const { trigger } = renderPicker();
    fireEvent.pointerDown(trigger, { pointerType: 'mouse' });
    fireEvent.click(trigger, { detail: 1 });
    act(() => screen.getByRole('searchbox').focus());
    // Closed by a press outside: the search field unmounts without any focus event.
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('listbox')).toBeNull();

    tapOpen(trigger);
    setNarrow(true);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('searchbox')).not.toHaveFocus();
    expect(dialog).toHaveFocus();
  });

  it('keeps search focus across a switch in browsers that blur a field as it is removed', async () => {
    const removeChild = Node.prototype.removeChild;
    const blurOnRemove = vi.spyOn(Node.prototype, 'removeChild').mockImplementation(function (
      this: Node,
      child,
    ) {
      const active = document.activeElement;
      if (active instanceof HTMLElement && child.contains(active)) active.blur();
      return removeChild.call(this, child) as typeof child;
    });
    try {
      const setNarrow = controllableViewport(false);
      const { trigger } = renderPicker();
      fireEvent.pointerDown(trigger, { pointerType: 'mouse' });
      fireEvent.click(trigger, { detail: 1 });
      act(() => screen.getByRole('searchbox').focus());

      setNarrow(true);
      await act(async () => {});
      expect(within(screen.getByRole('dialog')).getByRole('searchbox')).toHaveFocus();
    } finally {
      blurOnRemove.mockRestore();
    }
  });

  it('forgets search focus that was blurred to a non-focusable area before a switch', async () => {
    const setNarrow = controllableViewport(false);
    const { trigger } = renderPicker();
    fireEvent.pointerDown(trigger, { pointerType: 'mouse' });
    fireEvent.click(trigger, { detail: 1 });
    const search = screen.getByRole('searchbox');
    act(() => search.focus());
    await act(async () => search.blur());

    setNarrow(true);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('searchbox')).not.toHaveFocus();
    expect(dialog).toHaveFocus();
  });
});

describe('Select on a narrow viewport (#1397)', () => {
  beforeEach(() => setNarrowViewport(true));

  it('a touch open shows a labelled sheet dialog without focusing the search field', () => {
    const { trigger } = renderPicker();
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    tapOpen(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Model' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByRole('searchbox')).not.toHaveFocus();
    expect(dialog).toHaveFocus();
    expect(within(dialog).getAllByRole('option')).toHaveLength(30);
  });

  it('a keyboard open still puts focus in the search field', () => {
    const { trigger } = renderPicker();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger, { detail: 0 });
    expect(within(screen.getByRole('dialog')).getByRole('searchbox')).toHaveFocus();
  });

  it('keeps the search field and status outside the listbox, and gives options touch-sized rows', () => {
    const { trigger } = renderPicker();
    tapOpen(trigger);
    const dialog = screen.getByRole('dialog');
    const listbox = within(dialog).getByRole('listbox', { name: 'Model' });
    expect(within(listbox).queryByRole('searchbox')).toBeNull();
    for (const option of within(listbox).getAllByRole('option')) {
      expect(option.className).toContain('min-h-11');
    }
  });

  it('touching inside the portalled sheet does not close it, and typing filters', async () => {
    const user = userEvent.setup();
    const { trigger } = renderPicker();
    tapOpen(trigger);
    const search = within(screen.getByRole('dialog')).getByRole('searchbox');
    fireEvent.touchStart(search);
    fireEvent.mouseDown(search);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(search);
    await user.keyboard('Model 2');
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(10);
  });

  it('Escape from the search field returns focus to the trigger even if the sheet never sees it', () => {
    const { trigger } = renderPicker();
    // In a browser, React commits Select's close between the two document keydown listeners, so the
    // sheet unmounts before its own Escape listener runs. A listener registered between them that
    // stops the event reproduces that order (jsdom runs no microtask checkpoint between listeners).
    const browserOrder = (event: KeyboardEvent) => event.stopImmediatePropagation();
    document.addEventListener('keydown', browserOrder);
    try {
      tapOpen(trigger);
      const search = within(screen.getByRole('dialog')).getByRole('searchbox');
      act(() => search.focus());
      fireEvent.keyDown(search, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(trigger).toHaveFocus();
    } finally {
      document.removeEventListener('keydown', browserOrder);
    }
  });

  it('choosing a model closes the sheet and returns focus to the trigger', () => {
    const { trigger, onChange } = renderPicker();
    tapOpen(trigger);
    fireEvent.click(screen.getByRole('option', { name: 'Model 07' }));
    expect(onChange).toHaveBeenCalledWith('m-7');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it.each([
    ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
    [
      'the backdrop',
      () => {
        const backdrop = document.querySelector('[aria-hidden="true"].fixed.inset-0');
        if (!backdrop) throw new Error('no backdrop');
        fireEvent.click(backdrop);
      },
    ],
  ])('closing with %s returns focus to the trigger', (_how, close) => {
    const { trigger, onChange } = renderPicker();
    tapOpen(trigger);
    close();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('a non-searchable Select stays a popover', () => {
    const { trigger } = renderPicker({ searchable: false });
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
    tapOpen(trigger);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });
});

describe('Select popover placement (#1397)', () => {
  beforeEach(() => setNarrowViewport(false));

  it('opens upward with a measured height when the trigger sits near the bottom edge', () => {
    const { trigger } = renderPicker();
    trigger.getBoundingClientRect = () =>
      ({
        left: 0,
        right: 200,
        width: 200,
        top: window.innerHeight - 60,
        bottom: window.innerHeight - 20,
      }) as DOMRect;
    tapOpen(trigger);
    const panel = screen.getByRole('listbox').closest('[data-placement]') as HTMLElement | null;
    expect(panel?.parentElement).toBe(document.body);
    expect(panel?.getAttribute('data-placement')).toBe('top');
    expect(panel?.style.position).toBe('fixed');
    expect(panel?.className).toContain('z-[var(--sc-z-popover)]');
    expect(panel?.style.maxHeight).toBe('384px');
  });

  it('opens downward with room below', () => {
    const { trigger } = renderPicker();
    trigger.getBoundingClientRect = () =>
      ({ left: 0, right: 200, width: 200, top: 40, bottom: 80 }) as DOMRect;
    tapOpen(trigger);
    const panel = screen.getByRole('listbox').closest('[data-placement]') as HTMLElement | null;
    expect(panel?.parentElement).toBe(document.body);
    expect(panel?.getAttribute('data-placement')).toBe('bottom');
    expect(panel?.style.position).toBe('fixed');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Select accessible name without ariaLabel (#1397)', () => {
  function renderLabelled(props: Partial<React.ComponentProps<typeof Select>>) {
    render(
      <>
        <label htmlFor="model-select">Writing model</label>
        <Select id="model-select" value="m-0" onChange={vi.fn()} options={MODELS} {...props} />
      </>,
    );
    return screen.getByRole('button', { name: 'Writing model' });
  }

  it('names the sheet and its listbox from an external <label for>', () => {
    setNarrowViewport(true);
    tapOpen(renderLabelled({ searchable: true }));
    const dialog = screen.getByRole('dialog', { name: 'Writing model' });
    expect(within(dialog).getByRole('listbox', { name: 'Writing model' })).toBeTruthy();
  });

  it('names the popover listbox from an external <label for>', () => {
    setNarrowViewport(false);
    tapOpen(renderLabelled({}));
    expect(screen.getByRole('listbox', { name: 'Writing model' })).toBeTruthy();
  });

  it('falls back to the visible text, so the sheet is never unnamed', () => {
    setNarrowViewport(true);
    render(<Select value="m-3" onChange={vi.fn()} options={MODELS} searchable />);
    tapOpen(screen.getByRole('button', { name: /Model 03/ }));
    expect(screen.getByRole('dialog', { name: 'Model 03' })).toBeTruthy();
  });

  it('names the sheet and listbox like the trigger reads: the selection before the placeholder', () => {
    setNarrowViewport(true);
    render(
      <Select
        value="m-3"
        onChange={vi.fn()}
        options={MODELS}
        placeholder="Choose model"
        searchable
      />,
    );
    tapOpen(screen.getByRole('button', { name: /Model 03/ }));
    const dialog = screen.getByRole('dialog', { name: 'Model 03' });
    expect(within(dialog).getByRole('listbox', { name: 'Model 03' })).toBeTruthy();
  });

  it('names the sheet by the placeholder when the selected option has an empty label', () => {
    setNarrowViewport(true);
    const options = [{ value: 'none', label: '' }, ...MODELS];
    render(
      <Select
        value="none"
        onChange={vi.fn()}
        options={options}
        placeholder="Choose model"
        searchable
      />,
    );
    tapOpen(screen.getByRole('button', { name: /Choose model/ }));
    const dialog = screen.getByRole('dialog', { name: 'Choose model' });
    expect(within(dialog).getByRole('listbox', { name: 'Choose model' })).toBeTruthy();
  });

  it('resolves aria-label, then a <label>, then the selected option, then the placeholder', () => {
    const trigger = document.createElement('button');
    trigger.id = 'name-order';
    const label = Object.assign(document.createElement('label'), {
      htmlFor: 'name-order',
      textContent: ' Label ',
    });
    document.body.append(label, trigger);
    const text = { placeholder: 'Placeholder', selectedLabel: 'Selected' };
    expect(controlNameOf(trigger, { ariaLabel: 'Aria', ...text })).toBe('Aria');
    expect(controlNameOf(trigger, text)).toBe('Label');
    expect(controlNameOf(null, text)).toBe('Selected');
    expect(controlNameOf(null, { placeholder: 'Placeholder' })).toBe('Placeholder');
    expect(controlNameOf(null, { selectedLabel: 'Selected' })).toBe('Selected');
    expect(controlNameOf(null, { selectedLabel: '', placeholder: 'Placeholder' })).toBe(
      'Placeholder',
    );
    expect(controlNameOf(null, {})).toBe('');
    label.remove();
    trigger.remove();
  });
});

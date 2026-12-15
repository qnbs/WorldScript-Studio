/**
 * #1393: opening a searchable Select by touch must not focus its search field (that summons the
 * on-screen keyboard over the list); keyboard and mouse opens keep the search shortcut.
 */

import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Select, shouldFocusSearchOnOpen } from '../../components/ui/Select';

const MODELS = [
  { value: 'model-a', label: 'Alpha Writer' },
  { value: 'model-b', label: 'Beta Drafter' },
  { value: 'model-c', label: 'Gamma Editor' },
];

function renderSearchable(props: Partial<React.ComponentProps<typeof Select>> = {}) {
  const onChange = vi.fn();
  const view = render(
    <Select
      value="model-a"
      onChange={onChange}
      options={MODELS}
      ariaLabel="Model"
      searchable
      searchPlaceholder="Search models"
      {...props}
    />,
  );
  const trigger = screen.getByRole('button', { name: 'Model' });
  return { ...view, onChange, trigger };
}

describe('shouldFocusSearchOnOpen', () => {
  it.each([
    [0, null, true],
    [0, 'touch', true],
    [1, 'mouse', true],
    [1, 'touch', false],
    [1, 'pen', false],
    [1, null, false],
    [1, '', false],
  ])('detail %i, pointerType %j -> %s', (detail, pointerType, expected) => {
    expect(shouldFocusSearchOnOpen(detail, pointerType)).toBe(expected);
  });
});

describe('Select search focus on open (#1393)', () => {
  it('a touch tap opens the list without focusing the search field', async () => {
    const user = userEvent.setup();
    const { trigger } = renderSearchable();
    await user.pointer({ keys: '[TouchA]', target: trigger });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).not.toHaveFocus();
    expect(document.activeElement).not.toBeInstanceOf(HTMLInputElement);
  });

  // user-event emits no click for a pen, so this sends the sequence a browser emits for a pen tap.
  it('a pen tap opens the list without focusing the search field', () => {
    const { trigger } = renderSearchable();
    fireEvent.pointerDown(trigger, { pointerType: 'pen' });
    fireEvent.click(trigger, { detail: 1 });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).not.toHaveFocus();
  });

  it('a mouse click still focuses the search field', async () => {
    const user = userEvent.setup();
    const { trigger } = renderSearchable();
    await user.click(trigger);
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });

  it.each(['{Enter}', ' '])(
    'opening with %j from the keyboard focuses the search field',
    async (key) => {
      const user = userEvent.setup();
      const { trigger } = renderSearchable();
      await user.tab();
      expect(trigger).toHaveFocus();
      await user.keyboard(key);
      expect(screen.getByRole('searchbox')).toHaveFocus();
    },
  );

  it('a touch that never became a click does not suppress a later keyboard open', () => {
    const { trigger } = renderSearchable();
    fireEvent.pointerDown(trigger, { pointerType: 'touch' });
    // The touch turned into a scroll: no click. Later the user opens the list from the keyboard.
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger, { detail: 0 });
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });

  it('a stale touch does not suppress a later click without a pointerdown', () => {
    const { trigger } = renderSearchable();
    fireEvent.pointerDown(trigger, { pointerType: 'touch' });
    fireEvent.click(trigger, { detail: 1 });
    expect(screen.getByRole('searchbox')).not.toHaveFocus();
    fireEvent.click(trigger, { detail: 1 });
    expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.pointerDown(trigger, { pointerType: 'mouse' });
    fireEvent.click(trigger, { detail: 1 });
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });

  it('after a touch open, tapping the search field focuses it and typing filters', async () => {
    const user = userEvent.setup();
    const { trigger } = renderSearchable();
    await user.pointer({ keys: '[TouchA]', target: trigger });
    const search = screen.getByRole('searchbox');
    await user.pointer({ keys: '[TouchA]', target: search });
    expect(search).toHaveFocus();
    await user.keyboard('gamma');
    const listbox = screen.getByRole('listbox');
    expect(
      within(listbox)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Gamma Editor']);
  });

  it('a catalogue refresh while the list is open neither steals focus nor clears the query', async () => {
    const user = userEvent.setup();
    const { trigger, rerender, onChange } = renderSearchable();
    await user.pointer({ keys: '[TouchA]', target: trigger });
    expect(screen.getByRole('searchbox')).not.toHaveFocus();
    rerender(
      <Select
        value="model-a"
        onChange={onChange}
        options={[...MODELS, { value: 'model-d', label: 'Delta Planner' }]}
        ariaLabel="Model"
        searchable
        searchPlaceholder="Search models"
      />,
    );
    expect(screen.getByRole('searchbox')).not.toHaveFocus();
    const search = screen.getByRole('searchbox');
    await user.pointer({ keys: '[TouchA]', target: search });
    await user.keyboard('delta');
    rerender(
      <Select
        value="model-a"
        onChange={onChange}
        options={[...MODELS, { value: 'model-d', label: 'Delta Planner' }]}
        ariaLabel="Model"
        searchable
        searchPlaceholder="Search models"
      />,
    );
    expect(screen.getByRole('searchbox')).toHaveFocus();
    expect(screen.getByRole('searchbox')).toHaveValue('delta');
  });

  it('Escape from the search field closes the list and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    const { trigger } = renderSearchable();
    await user.click(trigger);
    expect(screen.getByRole('searchbox')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('choosing an option closes the list and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    const { trigger, onChange } = renderSearchable();
    await user.pointer({ keys: '[TouchA]', target: trigger });
    await user.pointer({
      keys: '[TouchA]',
      target: screen.getByRole('option', { name: 'Beta Drafter' }),
    });
    expect(onChange).toHaveBeenCalledWith('model-b');
    expect(trigger).toHaveFocus();
  });
});

describe('Select listbox semantics', () => {
  it('keeps the search field and the no-results status outside the listbox', async () => {
    const user = userEvent.setup();
    const { trigger } = renderSearchable();
    await user.click(trigger);
    const listbox = screen.getByRole('listbox', { name: 'Model' });
    expect(within(listbox).queryByRole('searchbox')).toBeNull();
    await user.keyboard('zzz');
    expect(screen.getByRole('status')).toHaveTextContent('common.noResults');
    expect(within(screen.getByRole('listbox')).queryByRole('status')).toBeNull();
  });

  it('describes a grouped option by its group heading', async () => {
    const user = userEvent.setup();
    render(
      <Select
        value="a"
        onChange={vi.fn()}
        ariaLabel="Model"
        groups={[
          { label: 'Provider One', options: [{ value: 'a', label: 'A' }] },
          { label: 'Provider Two', options: [{ value: 'b', label: 'B' }] },
        ]}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Model' }));
    expect(screen.getByRole('option', { name: 'B' })).toHaveAccessibleDescription('Provider Two');
    expect(screen.getByRole('option', { name: 'A' })).toHaveAccessibleDescription('Provider One');
  });
});

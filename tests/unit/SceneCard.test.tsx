/**
 * Tests for components/scene-board/SceneCard.tsx
 * QNBS-v3: Mocks @dnd-kit/sortable + UI atoms; tests render, edit mode, delete, reorder.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock('@dnd-kit/sortable', () => ({
  useSortable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: vi.fn(),
    transform: null,
    transition: undefined,
    isDragging: false,
  }),
}));

vi.mock('@dnd-kit/utilities', () => ({
  CSS: { Transform: { toString: () => '' } },
}));

// Textarea and Input use useAppSelector — mock them to avoid Redux store dep
vi.mock('../../components/ui/Textarea', () => ({
  Textarea: vi.fn(
    ({
      value,
      onChange,
      placeholder,
      ...rest
    }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => (
      <textarea value={value} onChange={onChange} placeholder={placeholder} {...rest} />
    ),
  ),
}));

vi.mock('../../components/ui/Input', () => ({
  Input: vi.fn(
    ({ value, onChange, placeholder, ...rest }: React.InputHTMLAttributes<HTMLInputElement>) => (
      <input value={value} onChange={onChange} placeholder={placeholder} {...rest} />
    ),
  ),
}));

vi.mock('../../components/ui/Select', () => ({
  Select: vi.fn(
    ({
      value,
      onChange,
      ariaLabel,
      options = [],
    }: {
      value: string;
      onChange: (value: string) => void;
      ariaLabel?: string;
      options?: Array<{ value: string; label: string; disabled?: boolean }>;
    }) => (
      <select aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} disabled={opt.disabled}>
            {opt.label}
          </option>
        ))}
      </select>
    ),
  ),
}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import type React from 'react';
import { ActionCreators } from 'redux-undo';
import type { RootState } from '../../app/store';
import { setupStore } from '../../app/store';
import { SceneCard } from '../../components/scene-board/SceneCard';
import { projectActions } from '../../features/project/projectSlice';
import { parseImportedProjectJson } from '../../services/projectImportSchema';
import type { StorySection } from '../../types';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

// t returns key with replacements serialized (like '{title}' replaced)
const t = (k: string, opts?: Record<string, string>) => (opts ? `${k}:${JSON.stringify(opts)}` : k);

const SECTION: StorySection = {
  id: 'sec-1',
  title: 'The Arrival',
  content: '',
  act: 1,
  wordCount: 150,
  color: '#3b82f6',
  status: 'draft',
  summary: 'Character arrives in town',
};

const BASE_PROPS = {
  section: SECTION,
  characters: [],
  locationOptions: [],
  t,
  onUpdate: vi.fn(),
  onDelete: vi.fn(),
  sceneIndexInAct: 1,
  actLaneLength: 3,
  onReorderInAct: vi.fn(),
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('SceneCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the section title', () => {
    render(<SceneCard {...BASE_PROPS} />);
    expect(screen.getByText('The Arrival')).toBeInTheDocument();
  });

  it('renders the section summary', () => {
    render(<SceneCard {...BASE_PROPS} />);
    expect(screen.getByText('Character arrives in town')).toBeInTheDocument();
  });

  it('renders the word count', () => {
    render(<SceneCard {...BASE_PROPS} />);
    expect(screen.getByText(/150/)).toBeInTheDocument();
  });

  it('renders edit button with aria-label', () => {
    render(<SceneCard {...BASE_PROPS} />);
    const editBtn = screen.getByRole('button', {
      name: t('sceneboard.editScene', { title: 'The Arrival' }),
    });
    expect(editBtn).toBeInTheDocument();
  });

  it('enters edit mode when edit button is clicked', async () => {
    const user = userEvent.setup();
    render(<SceneCard {...BASE_PROPS} />);
    await user.click(
      screen.getByRole('button', { name: t('sceneboard.editScene', { title: 'The Arrival' }) }),
    );
    // In edit mode, save and cancel buttons appear
    expect(screen.getByText('common.save')).toBeInTheDocument();
    expect(screen.getByText('common.cancel')).toBeInTheDocument();
  });

  it('calls onUpdate when save is clicked in edit mode', async () => {
    const onUpdate = vi.fn();
    const user = userEvent.setup();
    render(<SceneCard {...BASE_PROPS} onUpdate={onUpdate} />);
    await user.click(
      screen.getByRole('button', { name: t('sceneboard.editScene', { title: 'The Arrival' }) }),
    );
    await user.click(screen.getByText('common.save'));
    expect(onUpdate).toHaveBeenCalledWith('sec-1', expect.any(Object));
  });

  it('calls onDelete when delete button clicked in edit mode', async () => {
    const onDelete = vi.fn();
    const user = userEvent.setup();
    render(<SceneCard {...BASE_PROPS} onDelete={onDelete} />);
    await user.click(
      screen.getByRole('button', { name: t('sceneboard.editScene', { title: 'The Arrival' }) }),
    );
    await user.click(screen.getByText('common.delete'));
    expect(onDelete).toHaveBeenCalledWith('sec-1');
  });

  it('exits edit mode when cancel is clicked', async () => {
    const user = userEvent.setup();
    render(<SceneCard {...BASE_PROPS} />);
    await user.click(
      screen.getByRole('button', { name: t('sceneboard.editScene', { title: 'The Arrival' }) }),
    );
    await user.click(screen.getByText('common.cancel'));
    expect(screen.queryByText('common.save')).not.toBeInTheDocument();
  });

  it('disables move-up button when at first position', () => {
    render(<SceneCard {...BASE_PROPS} sceneIndexInAct={0} />);
    expect(screen.getByRole('button', { name: 'common.moveUp' })).toBeDisabled();
  });

  it('disables move-down button when at last position', () => {
    render(<SceneCard {...BASE_PROPS} sceneIndexInAct={2} actLaneLength={3} />);
    expect(screen.getByRole('button', { name: 'common.moveDown' })).toBeDisabled();
  });

  it('calls onReorderInAct with down when move-down is clicked', async () => {
    const onReorderInAct = vi.fn();
    const user = userEvent.setup();
    render(
      <SceneCard
        {...BASE_PROPS}
        onReorderInAct={onReorderInAct}
        sceneIndexInAct={0}
        actLaneLength={3}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'common.moveDown' }));
    expect(onReorderInAct).toHaveBeenCalledWith('sec-1', 'down');
  });

  it('calls onReorderInAct with up when move-up is clicked', async () => {
    const onReorderInAct = vi.fn();
    const user = userEvent.setup();
    render(
      <SceneCard
        {...BASE_PROPS}
        onReorderInAct={onReorderInAct}
        sceneIndexInAct={2}
        actLaneLength={3}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'common.moveUp' }));
    expect(onReorderInAct).toHaveBeenCalledWith('sec-1', 'up');
  });

  it('assigns a selected location and clears it explicitly via locationNone', async () => {
    const onUpdate = vi.fn();
    const user = userEvent.setup();
    const locationOptions = [{ id: 'loc-1', label: 'Nordreich: Nordtor' }];
    const { rerender } = render(
      <SceneCard {...BASE_PROPS} locationOptions={locationOptions} onUpdate={onUpdate} />,
    );

    await user.click(
      screen.getByRole('button', { name: t('sceneboard.editScene', { title: 'The Arrival' }) }),
    );
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'sceneboard.timeline.locationLabel' }),
      'loc-1',
    );
    await user.click(screen.getByText('common.save'));

    expect(onUpdate).toHaveBeenLastCalledWith(
      'sec-1',
      expect.objectContaining({ sceneLocationId: 'loc-1' }),
    );

    rerender(
      <SceneCard
        {...BASE_PROPS}
        section={{ ...SECTION, sceneLocationId: 'loc-1' }}
        locationOptions={locationOptions}
        onUpdate={onUpdate}
      />,
    );

    await user.click(
      screen.getByRole('button', { name: t('sceneboard.editScene', { title: 'The Arrival' }) }),
    );
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'sceneboard.timeline.locationLabel' }),
      '',
    );
    await user.click(screen.getByText('common.save'));

    const [, clearedChanges] = onUpdate.mock.calls.at(-1) as [string, Partial<StorySection>];
    expect('sceneLocationId' in clearedChanges).toBe(true);
    expect(clearedChanges.sceneLocationId).toBeUndefined();
  });

  it('surfaces stale sceneLocationId as missing, preserves it on unrelated edits, and clears it when chosen', async () => {
    const onUpdate = vi.fn();
    const user = userEvent.setup();
    const staleSection: StorySection = { ...SECTION, sceneLocationId: ' loc-stale ' };

    render(<SceneCard {...BASE_PROPS} section={staleSection} onUpdate={onUpdate} />);

    await user.click(
      screen.getByRole('button', { name: t('sceneboard.editScene', { title: 'The Arrival' }) }),
    );
    const locationSelect = screen.getByRole('combobox', {
      name: 'sceneboard.timeline.locationLabel',
    }) as HTMLSelectElement;
    expect(locationSelect.value).toBe(' loc-stale ');
    expect(screen.getByRole('option', { name: 'manuscript.location.missing' })).toBeInTheDocument();
    await user.click(screen.getByText('common.save'));

    const [, unrelatedChanges] = onUpdate.mock.calls.at(-1) as [string, Partial<StorySection>];
    expect('sceneLocationId' in unrelatedChanges).toBe(false);

    await user.click(
      screen.getByRole('button', { name: t('sceneboard.editScene', { title: 'The Arrival' }) }),
    );
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'sceneboard.timeline.locationLabel' }),
      '',
    );
    await user.click(screen.getByText('common.save'));

    const [, clearedChanges] = onUpdate.mock.calls.at(-1) as [string, Partial<StorySection>];
    expect('sceneLocationId' in clearedChanges).toBe(true);
    expect(clearedChanges.sceneLocationId).toBeUndefined();
  });

  it('does not delete a location restored by undo while the card editor stays open', async () => {
    const onUpdate = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<SceneCard {...BASE_PROPS} onUpdate={onUpdate} />);

    await user.click(
      screen.getByRole('button', { name: t('sceneboard.editScene', { title: 'The Arrival' }) }),
    );
    // Simulate Undo restoring sceneLocationId while the editor remains open.
    rerender(
      <SceneCard
        {...BASE_PROPS}
        section={{ ...SECTION, sceneLocationId: 'loc-restored' }}
        onUpdate={onUpdate}
      />,
    );

    await user.click(screen.getByText('common.save'));

    const [, changes] = onUpdate.mock.calls.at(-1) as [string, Partial<StorySection>];
    expect('sceneLocationId' in changes).toBe(false);
  });

  it('omits sceneLocationId when changed and reverted back to none on an unassigned scene', async () => {
    const onUpdate = vi.fn();
    const user = userEvent.setup();
    const locationOptions = [{ id: 'loc-1', label: 'Nordreich: Nordtor' }];
    render(<SceneCard {...BASE_PROPS} locationOptions={locationOptions} onUpdate={onUpdate} />);

    await user.click(
      screen.getByRole('button', { name: t('sceneboard.editScene', { title: 'The Arrival' }) }),
    );
    const locationSelect = screen.getByRole('combobox', {
      name: 'sceneboard.timeline.locationLabel',
    });
    await user.selectOptions(locationSelect, 'loc-1');
    await user.selectOptions(locationSelect, '');
    await user.click(screen.getByText('common.save'));

    const [, changes] = onUpdate.mock.calls.at(-1) as [string, Partial<StorySection>];
    expect('sceneLocationId' in changes).toBe(false);
  });

  it('deletes sceneLocationId in Redux, supports undo/redo, and round-trips through project import', () => {
    const store = setupStore();
    const getSection = () =>
      (store.getState() as RootState).project.present.data.manuscript.find((s) => s.id === 'sec-1');

    store.dispatch(
      projectActions.setManuscript([{ ...SECTION, id: 'sec-1', sceneLocationId: 'loc-1' }]),
    );
    expect(getSection()?.sceneLocationId).toBe('loc-1');

    // Unknown section ID is a safe no-op.
    store.dispatch(
      projectActions.updateManuscriptSection({
        id: 'sec-unknown',
        changes: { sceneLocationId: undefined },
      }),
    );
    expect(getSection()?.sceneLocationId).toBe('loc-1');

    // Unrelated update preserves existing sceneLocationId.
    store.dispatch(
      projectActions.updateManuscriptSection({
        id: 'sec-1',
        changes: { title: 'The Arrival (Edited)' },
      }),
    );
    expect(getSection()?.sceneLocationId).toBe('loc-1');

    // Assigning a new sceneLocationId updates the section directly.
    store.dispatch(
      projectActions.updateManuscriptSection({
        id: 'sec-1',
        changes: { sceneLocationId: 'loc-2' },
      }),
    );
    expect(getSection()?.sceneLocationId).toBe('loc-2');

    // Explicit clear deletes the property so no sentinel or undefined key persists.
    store.dispatch(
      projectActions.updateManuscriptSection({
        id: 'sec-1',
        changes: { sceneLocationId: undefined },
      }),
    );
    const cleared = getSection();
    expect(cleared).toBeDefined();
    expect(cleared?.sceneLocationId).toBeUndefined();
    expect(cleared && 'sceneLocationId' in cleared).toBe(false);

    // JSON serialization + import parser round-trip stays clean.
    const projectData = (store.getState() as RootState).project.present.data;
    const serialized = JSON.stringify({
      id: projectData.id,
      title: projectData.title || 'Untitled',
      logline: projectData.logline,
      manuscript: projectData.manuscript,
      characters: [],
      worlds: [],
    });
    const parsed = parseImportedProjectJson(serialized);
    const importedSection = parsed.manuscript?.[0];
    expect(importedSection).toBeDefined();
    expect(importedSection?.sceneLocationId).toBeUndefined();
    expect(importedSection && 'sceneLocationId' in importedSection).toBe(false);

    // Undo restores the cleared location; Redo clears it again.
    store.dispatch(ActionCreators.undo());
    expect(getSection()?.sceneLocationId).toBe('loc-2');

    store.dispatch(ActionCreators.redo());
    const reCleared = getSection();
    expect(reCleared?.sceneLocationId).toBeUndefined();
    expect(reCleared && 'sceneLocationId' in reCleared).toBe(false);
  });
});

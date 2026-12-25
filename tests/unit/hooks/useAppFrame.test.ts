import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useAppFrame, useIsFocused } from '../../../hooks/useAppFrame';
import type { View } from '../../../types';

const mocks = vi.hoisted(() => ({ state: {} as unknown }));
vi.mock('../../../app/hooks', () => ({
  useAppSelector: (select: (state: unknown) => unknown) => select(mocks.state),
}));
vi.mock('../../../features/project/projectSelectors', () => ({
  selectProjectData: (state: { project?: unknown }) => state.project,
}));

const book = { manuscript: [{ id: 's1' }] };
const at = (view: View, project: unknown, advancedEditor?: { zenMode: boolean }) => {
  mocks.state = { project, settings: { advancedEditor } };
  return renderHook(() => ({ frame: useAppFrame(view), isFocused: useIsFocused(view) })).result
    .current;
};

describe('useAppFrame', () => {
  it('leaves room for the header and the wide navigation outside the manuscript', () => {
    expect(at('dashboard', book).frame.column).toMatch(/pt-16 md:ms-64/);
    // Focus mode belongs to the manuscript and changes no other view.
    expect(at('dashboard', book, { zenMode: true })).toEqual(at('dashboard', book));
  });

  it.each([undefined, { manuscript: [] }])(
    'keeps the header until there is a chapter',
    (project) => {
      expect(at('manuscript', project).frame).toEqual(at('dashboard', book).frame);
    },
  );

  it('gives the header to the text while writing', () => {
    const { frame, isFocused } = at('manuscript', book);
    expect(frame.column).toMatch(/md:ms-19/);
    expect(frame.column).not.toContain('pt-16');
    expect(isFocused).toBe(false);
  });

  it('takes the navigation away as well in focus mode', () => {
    const { frame, isFocused } = at('manuscript', book, { zenMode: true });
    expect(frame.column).not.toMatch(/ms-/);
    expect(isFocused).toBe(true);
  });
});

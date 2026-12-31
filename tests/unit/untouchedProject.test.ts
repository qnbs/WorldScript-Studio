import { describe, expect, it } from 'vitest';
import { type RootState, setupStore } from '../../app/store';
import { projectActions } from '../../features/project/projectSlice';
import type { ProjectData } from '../../features/project/projectState';
import { isUntouchedProject } from '../../features/project/untouchedProject';

/** Decides whether replacing the open project may skip its safety copy, so every doubt means "keep it". */

const STARTER = {
  titles: ['My Untitled Story', 'Meine unbenannte Geschichte'],
  loglines: ['A journey begins', 'Eine Reise beginnt'],
  chapters: ['Chapter 1', 'Kapitel 1'],
};
const [title = '', germanTitle = ''] = STARTER.titles;
const [logline = '', germanLogline = ''] = STARTER.loglines;
const [chapter1Title = '', germanChapter = ''] = STARTER.chapters;

function freshProject(): ProjectData {
  const store = setupStore();
  store.dispatch(projectActions.resetProject({ title, logline, chapter1Title }));
  return (store.getState() as RootState).project.present.data;
}
const chapter = { id: 's1', title: chapter1Title, content: '' };

describe('a project nobody has worked in', () => {
  it('is the one the app starts with, and an empty one', () => {
    expect(isUntouchedProject(freshProject(), STARTER)).toBe(true);
    expect(isUntouchedProject({ ...freshProject(), manuscript: [] }, STARTER)).toBe(true);
    const loaded = { ...freshProject(), schemaVersion: 1, title: ' ', logline: '' };
    expect(isUntouchedProject(loaded, STARTER)).toBe(true);
  });

  it('is also one whose file has no manuscript', () => {
    const { manuscript: _none, ...bare } = freshProject();
    expect(isUntouchedProject(bare as ReturnType<typeof freshProject>, STARTER)).toBe(true);
  });

  it('is also one that was started before the language of the app was changed', () => {
    const german = {
      ...freshProject(),
      title: germanTitle,
      logline: germanLogline,
      manuscript: [{ ...chapter, title: germanChapter }],
    };
    expect(isUntouchedProject(german, STARTER)).toBe(true);
  });

  it.each<[string, Partial<ProjectData> & Record<string, unknown>]>([
    ['a title', { title: 'The Lighthouse' }],
    ['a logline', { logline: 'A keeper waits.' }],
    ['an outline', { outline: [{ id: 'o1', title: 'Storm', description: '' }] as never }],
    ['a research note', { binderNodes: [{ id: 'b1', title: 'Tides' }] as never }],
    ['a mind map', { mindMaps: [{ id: 'm1', name: 'Clues' }] as never }],
    ['text', { manuscript: [{ ...chapter, content: 'The lamp went out.' }] }],
    ['a named chapter', { manuscript: [{ ...chapter, title: 'Storm' }] }],
    ['notes to a chapter', { manuscript: [{ ...chapter, notes: 'Check the tide' }] }],
    ['a second chapter', { manuscript: [chapter, { ...chapter, id: 's2' }] }],
    ['tension on the plot board', { plotTensionOverrides: { s1: 4 } }],
    ['tension taken away on the plot board', { plotTensionOverrides: { s1: 0 } }],
    ['a writing goal', { projectGoals: { totalWordCount: 90000, targetDate: null } }],
    ['a field this version does not know', { futureWidget: { keep: ['me'] } }],
    ['an unknown switch turned on', { futureWidget: { enabled: true } }],
    ['an unknown switch turned off', { futureWidget: { enabled: false } }],
  ])('is not one with %s', (_name, work) => {
    expect(isUntouchedProject({ ...freshProject(), ...work }, STARTER)).toBe(false);
  });
});

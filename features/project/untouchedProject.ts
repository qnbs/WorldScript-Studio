import type { StorySection } from '../../types';
import type { ProjectData } from './projectState';
import { initialState } from './projectState';

/** The texts a new project starts with, in every language: it may be older than a language switch. */
export interface StarterTexts {
  readonly titles: readonly string[];
  readonly loglines: readonly string[];
  readonly chapters: readonly string[];
}

function holdsAnything(value: unknown): boolean {
  if (typeof value === 'string') return value.trim() !== '';
  if (typeof value === 'object' && value !== null) return Object.values(value).some(holdsAnything);
  // QNBS-v3: a switch somebody turned off is a choice too, so both values of a boolean count.
  return typeof value === 'boolean' || (typeof value === 'number' && value !== 0);
}

const isStarter = (value: string | undefined, starters: readonly string[]): boolean =>
  !value?.trim() || starters.includes(value);

function isUntouchedManuscript(
  sections: readonly StorySection[],
  chapters: readonly string[],
): boolean {
  const [first, ...more] = sections;
  if (!first) return true;
  const { id: _id, title, ...content } = first;
  return more.length === 0 && isStarter(title, chapters) && !holdsAnything(content);
}

const isDefaultGoal = (goals: ProjectData['projectGoals']): boolean =>
  JSON.stringify(goals ?? initialState.data.projectGoals) ===
  JSON.stringify(initialState.data.projectGoals);

/**
 * True only for a project nobody has worked in yet. Every field that holds something counts as
 * work, also one this version does not know, so a new field can never be lost by being forgotten here.
 */
export function isUntouchedProject(project: ProjectData, starter: StarterTexts): boolean {
  const { id: _id, title, logline, manuscript, projectGoals, ...work } = project;
  const { schemaVersion: _version, ...rest } = work as typeof work & { schemaVersion?: number };
  return (
    isStarter(title, starter.titles) &&
    isStarter(logline, starter.loglines) &&
    isUntouchedManuscript(manuscript ?? [], starter.chapters) &&
    isDefaultGoal(projectGoals) &&
    !holdsAnything(rest)
  );
}

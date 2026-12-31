import type { StorySection } from '../../types';
import type { ProjectData } from './projectState';
import { initialState } from './projectState';

/** The texts a new project starts with, in the language of the app. */
export interface StarterTexts {
  readonly title: string;
  readonly logline: string;
  readonly chapter: string;
}

function holdsAnything(value: unknown): boolean {
  if (typeof value === 'string') return value.trim() !== '';
  if (typeof value === 'object' && value !== null) return Object.values(value).some(holdsAnything);
  return typeof value === 'number' && value !== 0;
}

const isStarter = (value: string | undefined, starter: string): boolean =>
  !value?.trim() || value === starter;

function isUntouchedManuscript(sections: readonly StorySection[], chapter: string): boolean {
  const [first, ...more] = sections;
  if (!first) return true;
  const { id: _id, title, ...content } = first;
  return more.length === 0 && isStarter(title, chapter) && !holdsAnything(content);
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
    isStarter(title, starter.title) &&
    isStarter(logline, starter.logline) &&
    isUntouchedManuscript(manuscript ?? [], starter.chapter) &&
    isDefaultGoal(projectGoals) &&
    !holdsAnything(rest)
  );
}

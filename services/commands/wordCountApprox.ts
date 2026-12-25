import type { ProjectData } from '../../features/project/projectSlice';
import type { StorySection } from '../../types';
import { countWords } from '../wordCount';

// QNBS-v3 (#1348): a chapter that did not change is the same object, so only the one being written is counted again.
const counted = new WeakMap<StorySection, number>();

function wordsOf(section: StorySection): number {
  const known = counted.get(section);
  if (known !== undefined) return known;
  const text = section.content ?? '';
  const words = countWords(text.includes('<') ? text.replace(/<[^>]+>/g, ' ') : text);
  counted.set(section, words);
  return words;
}

export function approximateManuscriptWordCount(data: ProjectData | undefined): number {
  if (!data?.manuscript?.length) return 0;
  return data.manuscript.reduce((sum, section) => sum + wordsOf(section), 0);
}

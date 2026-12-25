import type { ProjectData } from '../../features/project/projectSlice';
import { countWords } from '../wordCount';

export function approximateManuscriptWordCount(data: ProjectData | undefined): number {
  if (!data?.manuscript?.length) return 0;
  let n = 0;
  for (const s of data.manuscript) {
    const text = s.content ?? '';
    n += countWords(text.includes('<') ? text.replace(/<[^>]+>/g, ' ') : text);
  }
  return n;
}

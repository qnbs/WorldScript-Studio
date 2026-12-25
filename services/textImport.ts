import type { StorySection } from '../types';

export type ImportedChapter = Pick<StorySection, 'title' | 'content'>;

/** What the file dialog offers. */
export const TEXT_FILES = '.docx,.md,.markdown,.txt';

/** Splits before every heading of the highest level in use. Text without headings stays one chapter without a title. */
export function chaptersFromMarkdown(source: string): ImportedChapter[] {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const heading = ['#', '##'].find((mark) => new RegExp(`^${mark} +\\S`, 'm').test(text));
  if (!heading) return text.trim() ? [{ title: '', content: text.trim() }] : [];
  return text
    .split(new RegExp(`^(?=${heading} +\\S)`, 'm'))
    .map((part) => {
      if (!part.startsWith(`${heading} `)) return { title: '', content: part.trim() };
      const [first = '', ...rest] = part.split('\n');
      return { title: first.replace(/^#+ +/, '').trim(), content: rest.join('\n').trim() };
    })
    .filter(({ title, content }) => title || content);
}

function textOf(block: Element): string {
  for (const lineBreak of block.querySelectorAll('br')) lineBreak.replaceWith('\n');
  return block.textContent?.trim() ?? '';
}

/** Word marks chapters with heading styles. Paragraphs stay apart by an empty line, as in the rest of the app. */
export function chaptersFromHtml(html: string): ImportedChapter[] {
  // The document is only read, never shown, so nothing in it can run or load.
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  const heading = ['H1', 'H2'].find((name) => body.querySelector(name));
  const chapters: { title: string; paragraphs: string[] }[] = [{ title: '', paragraphs: [] }];
  for (const block of body.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li')) {
    const text = textOf(block);
    if (block.tagName === heading && text) chapters.push({ title: text, paragraphs: [] });
    else if (text) chapters.at(-1)?.paragraphs.push(text);
  }
  return chapters
    .map(({ title, paragraphs }) => ({ title, content: paragraphs.join('\n\n') }))
    .filter(({ title, content }) => title || content);
}

export async function chaptersFromFile(file: File): Promise<ImportedChapter[]> {
  if (!/\.docx$/i.test(file.name)) return chaptersFromMarkdown(await file.text());
  const mammoth = await import('mammoth');
  const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  return chaptersFromHtml(value);
}

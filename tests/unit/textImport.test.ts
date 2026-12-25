import { describe, expect, it, vi } from 'vitest';
import {
  chaptersFromFile,
  chaptersFromHtml,
  chaptersFromMarkdown,
} from '../../services/textImport';

// Outside the browser mammoth takes a buffer; the app passes what the browser version takes.
vi.mock('mammoth', async (original) => {
  const { default: mammoth } = await original<{ default: typeof import('mammoth') }>();
  return {
    convertToHtml: ({ arrayBuffer }: { arrayBuffer: ArrayBuffer }) =>
      mammoth.convertToHtml({ buffer: Buffer.from(arrayBuffer) }),
  };
});

describe('chapters from Markdown and plain text', () => {
  it('starts a chapter at every main heading and keeps the text before the first one', () => {
    expect(
      chaptersFromMarkdown('Vorwort\n\n# Ebbe\n\nText\n\n## Teil\n\nMehr\n# Flut\nEnde'),
    ).toEqual([
      { title: '', content: 'Vorwort' },
      { title: 'Ebbe', content: 'Text\n\n## Teil\n\nMehr' },
      { title: 'Flut', content: 'Ende' },
    ]);
  });

  it('uses the second level when there is no first one', () => {
    expect(chaptersFromMarkdown('## Eins\nA\n### Teil\nB\n## Zwei\nC')).toEqual([
      { title: 'Eins', content: 'A\n### Teil\nB' },
      { title: 'Zwei', content: 'C' },
    ]);
  });

  it('keeps text without headings as it is, also scene breaks and a hash inside a line', () => {
    const text = 'Größe über alles\n\n***\n\n#Husum ist ein Ort';
    expect(chaptersFromMarkdown(`\uFEFF${text.replaceAll('\n', '\r\n')}\r\n`)).toEqual([
      { title: '', content: text },
    ]);
  });

  it('finds nothing in an empty text', () => {
    expect(chaptersFromMarkdown(' \n\n ')).toEqual([]);
  });
});

describe('chapters from Word', () => {
  it('uses heading styles and keeps paragraphs, lists and line breaks apart', () => {
    const html =
      '<p>Vorab</p><h1>Ebbe</h1><p>Um <em>drei</em> Uhr.</p><p></p><p>Zeile<br>zwei</p><h2>Teil</h2><ul><li>Punkt</li></ul><h1>Flut</h1><p>Ende</p>';
    expect(chaptersFromHtml(html)).toEqual([
      { title: '', content: 'Vorab' },
      { title: 'Ebbe', content: 'Um drei Uhr.\n\nZeile\nzwei\n\nTeil\n\nPunkt' },
      { title: 'Flut', content: 'Ende' },
    ]);
  });

  it('reads a real Word file', async () => {
    const { Document, HeadingLevel, Packer, Paragraph } = await import('docx');
    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({ text: 'Ebbe', heading: HeadingLevel.HEADING_1 }),
            new Paragraph('Größe über alles.'),
            new Paragraph('Zweiter Absatz.'),
          ],
        },
      ],
    });
    const bytes = await Packer.toBuffer(doc);
    const file = new File([new Uint8Array(bytes)], 'Buch.DOCX');
    // jsdom's File has no arrayBuffer in every version.
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => new Uint8Array(bytes).buffer,
    });
    expect(await chaptersFromFile(file)).toEqual([
      { title: 'Ebbe', content: 'Größe über alles.\n\nZweiter Absatz.' },
    ]);
  });
});

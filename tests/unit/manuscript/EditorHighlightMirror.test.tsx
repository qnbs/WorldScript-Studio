import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { EditorHighlightMirror } from '../../../components/manuscript/EditorHighlightMirror';
import {
  type KeyedParagraph,
  keyParagraphs,
  matchesInBlock,
} from '../../../components/manuscript/mirrorParagraphs';
import type { LanguageToolMatch } from '../../../services/languageToolService';

type Props = ComponentProps<typeof EditorHighlightMirror>;

const base: Props = {
  content: '',
  characterNames: new Set(['alice']),
  worldNames: new Set(['harbor']),
  typos: { teh: 'the' },
  languageToolActive: false,
  matches: [],
  onSpellError: vi.fn(),
};

const matchAt = (content: string, word: string, from = 0): LanguageToolMatch => ({
  offset: content.indexOf(word, from),
  length: word.length,
  message: `check ${word}`,
  shortMessage: '',
  replacements: [],
  matchedText: word,
  ruleId: 'RULE',
  category: 'TYPOS',
  categoryName: 'Typos',
  isSpelling: true,
});

function mount(props: Partial<Props>) {
  const view = render(<EditorHighlightMirror {...base} {...props} />);
  const update = (next: Partial<Props>) =>
    view.rerender(<EditorHighlightMirror {...base} {...props} {...next} />);
  return { ...view, update, paragraphs: () => [...view.container.children] };
}

/** Which paragraphs the browser has to lay out again after an update. */
async function changedParagraphs(view: ReturnType<typeof mount>, next: Partial<Props>) {
  const touched = new Set<Element>();
  const note = (node: Node | null) => {
    const paragraph = view.paragraphs().find((element) => element.contains(node));
    if (paragraph) touched.add(paragraph);
  };
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.target !== view.container) note(record.target);
      for (const added of record.addedNodes) note(added);
    }
  });
  observer.observe(view.container, { childList: true, characterData: true, subtree: true });
  view.update(next);
  await Promise.resolve();
  observer.disconnect();
  return [...touched].map((element) => view.paragraphs().indexOf(element));
}

describe('EditorHighlightMirror (#1348)', () => {
  it.each(['one', 'one\ntwo', 'one\n\n\ntwo', '\none', 'one\n', '\n', '  indented\n\ttab  '])(
    'keeps the text %j exactly as typed',
    (content) => {
      const { container, paragraphs } = mount({ content });
      expect(container.textContent).toBe(content);
      expect(paragraphs()).toHaveLength(content.split('\n').length);
    },
  );

  it('gives an empty last line its height without adding text', () => {
    const { paragraphs } = mount({ content: 'one\n' });
    expect(paragraphs()[1]?.innerHTML).toBe('<br>');
  });

  it('touches only the edited paragraph', async () => {
    const view = mount({ content: 'one\ntwo\nthree\nfour' });
    expect(await changedParagraphs(view, { content: 'one\ntwo!\nthree\nfour' })).toEqual([1]);
  });

  it('touches only the split paragraph and the new one when Enter is pressed', async () => {
    const view = mount({ content: 'one\ntwo words\nthree\nfour' });
    expect(await changedParagraphs(view, { content: 'one\ntwo\n words\nthree\nfour' })).toEqual([
      1, 2,
    ]);
    expect(view.container.textContent).toBe('one\ntwo\n words\nthree\nfour');
  });

  it('touches nothing else when a paragraph is removed', async () => {
    const view = mount({ content: 'one\ntwo\nthree\nfour' });
    expect(await changedParagraphs(view, { content: 'one\nthree\nfour' })).toEqual([]);
    expect(view.container.textContent).toBe('one\nthree\nfour');
  });

  it('marks known names and listed typos in every paragraph', () => {
    const { container } = mount({ content: 'Ask @Alice.\nIn #Harbor, teh end.\n@Bob and #Moon' });
    expect(container.querySelector('.mention-pill-character')?.textContent).toBe('@Alice');
    expect(container.querySelector('.mention-pill-world')?.textContent).toBe('#Harbor');
    expect(container.querySelectorAll('.mention-pill')).toHaveLength(2);
    expect(container.querySelector('.spell-error')?.textContent).toBe('teh');
  });

  it('marks a name on a line of its own', () => {
    const { container } = mount({ content: 'She met\n@Alice\nthere' });
    expect(container.querySelector('.mention-pill-character')?.textContent).toBe('@Alice');
  });

  it('places LanguageTool matches by their offset in the whole chapter', async () => {
    const content = 'word one\n\nword two word';
    const second = matchAt(content, 'word', 12);
    const onSpellError = vi.fn();
    const { container, paragraphs } = mount({
      content,
      languageToolActive: true,
      matches: [second],
      onSpellError,
    });
    const marked = container.querySelectorAll('.spell-error');
    expect(marked).toHaveLength(1);
    expect(paragraphs()[2]?.lastElementChild).toBe(marked[0]);
    await userEvent.click(marked[0] as Element);
    expect(onSpellError).toHaveBeenCalledWith(expect.anything(), 'word', second);
  });

  it('ignores the typo list and outdated matches while LanguageTool is active', () => {
    const content = 'teh start\nother text';
    const { container } = mount({
      content,
      languageToolActive: true,
      matches: [{ ...matchAt(content, 'other'), matchedText: 'older' }],
    });
    expect(container.querySelector('.spell-error')).toBeNull();
  });

  it('opens the correction from the keyboard at the word', async () => {
    const onSpellError = vi.fn();
    const { container } = mount({ content: 'teh end', onSpellError });
    (container.querySelector('.spell-error') as HTMLElement).focus();
    await userEvent.keyboard('x{Enter} ');
    expect(onSpellError).toHaveBeenCalledTimes(2);
    expect(onSpellError).toHaveBeenCalledWith(
      expect.objectContaining({ clientX: 0, clientY: 0 }),
      'teh',
      undefined,
    );
  });
});

describe('keyParagraphs', () => {
  let next = 0;
  const createKey = () => ++next;
  const start = (texts: string[]) => keyParagraphs([], texts, createKey);
  const keys = (paragraphs: KeyedParagraph[]) => paragraphs.map(({ key }) => key);

  it('keeps the keys around an insertion, a removal and a replacement', () => {
    const before = start(['a', 'b', 'c', 'd']);
    const [a, b, c, d] = keys(before);
    const inserted = keys(keyParagraphs(before, ['a', 'b', 'new', 'c', 'd'], createKey));
    expect(inserted).toEqual([a, b, expect.any(Number), c, d]);
    expect(keys(keyParagraphs(before, ['a', 'd'], createKey))).toEqual([a, d]);
    expect(keys(keyParagraphs(before, ['a', 'x', 'c', 'd'], createKey))).toEqual([a, b, c, d]);
  });

  it('never repeats a key, also with equal paragraphs', () => {
    let paragraphs = start(['', '', 'x', '']);
    for (const texts of [
      ['', '', '', 'x', ''],
      ['', ''],
      ['x', 'x', 'x', 'x'],
      [''],
      ['', 'x', ''],
    ]) {
      paragraphs = keyParagraphs(paragraphs, texts, createKey);
      expect(paragraphs.map(({ text }) => text)).toEqual(texts);
      expect(new Set(keys(paragraphs)).size).toBe(texts.length);
    }
  });

  it('leaves blocks without a match alone while matches exist elsewhere', () => {
    const [first, second] = [[{ key: 1, text: 'teh' }], [{ key: 2, text: 'end' }]];
    const matched = new Map([[1, { start: 0, matches: [] }]]);
    expect(matchesInBlock(first, matched)).toBe(matched);
    expect(matchesInBlock(second, matched)).toBe(matchesInBlock(second, new Map(matched)));
    expect(matchesInBlock(second, matched).size).toBe(0);
  });

  it('shows exactly the text of a long chapter after edits at the borders of its blocks', () => {
    let lines = Array.from({ length: 200 }, (_, i) => `Absatz ${i}`);
    const view = mount({ content: lines.join('\n') });
    const edits: ((current: string[]) => string[])[] = [
      (l) => l.with(63, 'Größe am Ende des ersten Blocks'),
      (l) => l.with(64, 'Größe am Anfang des zweiten'),
      (l) => l.toSpliced(64, 0, '', 'neu', ''),
      (l) => l.toSpliced(0, 70),
      (l) => l.toSpliced(l.length, 0, ...Array.from({ length: 130 }, (_, i) => `Anhang ${i}`)),
      (l) => l.slice(0, 64),
      () => ['nur noch eine Zeile'],
    ];
    for (const edit of edits) {
      lines = edit(lines);
      view.update({ content: lines.join('\n') });
      expect(view.paragraphs().map((p) => p.textContent?.replace(/\n$/, ''))).toEqual(lines);
      expect(view.container.textContent).toBe(lines.join('\n'));
    }
  });
});

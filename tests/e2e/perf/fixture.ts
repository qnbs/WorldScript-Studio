// Evidence only (#1323, #332): a deterministic synthetic manuscript chapter. It is a port of
// evidence/wayland/fixture.py and produces the identical text, so web and native desktop runs measure the
// same input. Distinct sentences in paragraphs of eight, framed by SYNTHSTART and SYNTHEND., no randomness.

const VOCAB = (
  'amber harbor lantern meadow quiet river stone window autumn copper falcon garden hollow island ' +
  'journey kettle ledger mirror north orchard pepper quarry raven silver thistle umber valley willow ' +
  'yonder zephyr'
).split(' ');

const word = (index: number): string => VOCAB[index % VOCAB.length] ?? '';

/** About `wordsWanted` words; `words` is the exact count, `text` the chapter. */
export function manuscriptFixture(wordsWanted: number): { text: string; words: number } {
  const paragraphs: string[] = [];
  let sentences = ['SYNTHSTART'];
  let count = 1;
  let i = 0;
  while (count < wordsWanted - 12) {
    const sentence = `Sentence ${i} keeps the ${word(i * 7)} ${word(i * 13)} near the ${word(i * 3)} ${word(i * 11 + 5)} today.`;
    sentences.push(sentence);
    count += sentence.split(' ').length;
    i += 1;
    if (i % 8 === 0) {
      paragraphs.push(sentences.join(' '));
      sentences = [];
    }
  }
  sentences.push('SYNTHEND.');
  count += 1;
  paragraphs.push(sentences.join(' '));
  return { text: paragraphs.join('\n\n'), words: count };
}

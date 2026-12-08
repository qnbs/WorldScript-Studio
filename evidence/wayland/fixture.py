#!/usr/bin/env python3
"""Evidence only (#1323), never merged: a deterministic synthetic manuscript chapter.

Prints about WORDS words (default 100000) of distinct sentences in paragraphs, framed by SYNTHSTART and
SYNTHEND. so a stored copy can be found and compared exactly. Uses no randomness: every run prints the same
text. The word count goes to stderr."""
import sys

words_wanted = int(sys.argv[1]) if len(sys.argv) > 1 else 100000
vocab = (
    'amber harbor lantern meadow quiet river stone window autumn copper falcon garden hollow island '
    'journey kettle ledger mirror north orchard pepper quarry raven silver thistle umber valley willow '
    'yonder zephyr'
).split()
k = len(vocab)
paragraphs, sentences, count, i = [], ['SYNTHSTART'], 1, 0
while count < words_wanted - 12:
    s = f'Sentence {i} keeps the {vocab[i * 7 % k]} {vocab[i * 13 % k]} near the {vocab[i * 3 % k]} {vocab[(i * 11 + 5) % k]} today.'
    sentences.append(s)
    count += len(s.split())
    i += 1
    if i % 8 == 0:
        paragraphs.append(' '.join(sentences))
        sentences = []
sentences.append('SYNTHEND.')
count += 1
paragraphs.append(' '.join(sentences))
sys.stdout.write('\n\n'.join(paragraphs))
print(f'fixture_words={count}', file=sys.stderr)

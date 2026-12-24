import { describe, expect, it } from 'vitest';
import { sceneAt, splitScenes } from '../../../components/manuscript/scenes';

describe('splitScenes', () => {
  it.each(['***', '* * *', '---', '#', '⁂', '  ***  '])('splits at a line with %s', (sign) => {
    const text = `Erste Szene.\n\n${sign}\n\nZweite Szene beginnt.`;
    const scenes = splitScenes(text);
    expect(scenes.map((s) => [text.slice(s.start, s.start + 6), s.words])).toEqual([
      ['Erste ', 2],
      ['Zweite', 3],
    ]);
  });

  it('leaves marks inside the text alone', () => {
    expect(splitScenes('Ein *betontes* Wort.\n# Überschrift\nWort --- Wort\n**')).toHaveLength(1);
  });

  it('skips empty parts and knows an empty chapter', () => {
    expect(splitScenes('***\n\n***\nText')).toHaveLength(1);
    expect(splitScenes('')).toEqual([]);
  });

  it('shortens a long opening at a word', () => {
    const [scene] = splitScenes(
      'Marten wartete nicht am Haus, sondern dort, wo das Haus gestanden hatte.',
    );
    expect(scene?.opening).toBe('Marten wartete nicht am Haus, sondern dort, wo das Haus…');
  });

  it('finds the scene of a place in the text', () => {
    const scenes = splitScenes('Eins\n***\nZwei\n***\nDrei');
    expect([0, 5, 9, 12, 99].map((place) => sceneAt(scenes, place))).toEqual([0, 0, 1, 1, 2]);
  });
});

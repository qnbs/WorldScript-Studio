import { describe, expect, it } from 'vitest';
import type { RootState } from '../../app/store';
import * as selectors from '../../features/project/projectSelectors';

/** Only the parts of the state that these selectors read. */
const stateWith = (data: unknown, history: { past?: unknown[]; future?: unknown[] } = {}) =>
  ({
    project: { past: [], future: [], ...history, present: { data } },
    settings: { advancedAi: {}, aiCreativity: 'Balanced' },
  }) as unknown as RootState;

const withoutProject = { settings: {} } as unknown as RootState;

describe('undo and redo', () => {
  it('are offered only while there is something to go back or forward to', () => {
    const edited = stateWith({}, { past: [{}] });
    expect(selectors.selectCanUndo(edited)).toBe(true);
    expect(selectors.selectCanRedo(edited)).toBe(false);
    const undone = stateWith({}, { future: [{}] });
    expect(selectors.selectCanUndo(undone)).toBe(false);
    expect(selectors.selectCanRedo(undone)).toBe(true);
  });

  it('are not offered before a project slice exists', () => {
    expect(selectors.selectCanUndo(withoutProject)).toBe(false);
    expect(selectors.selectCanRedo(withoutProject)).toBe(false);
  });
});

describe('without a loaded project', () => {
  it.each([
    ['selectManuscript', selectors.selectManuscript, []],
    ['selectOutline', selectors.selectOutline, []],
    ['selectRelationships', selectors.selectRelationships, []],
    ['selectStorySections', selectors.selectStorySections, []],
    ['selectWritingHistory', selectors.selectWritingHistory, []],
    [
      'selectProjectGoals',
      selectors.selectProjectGoals,
      { totalWordCount: 50000, targetDate: null },
    ],
    ['selectPlotConnections', selectors.selectPlotConnections, []],
    ['selectPlotSubplots', selectors.selectPlotSubplots, []],
    ['selectPlotTensionOverrides', selectors.selectPlotTensionOverrides, {}],
    ['selectProjectAiPreset', selectors.selectProjectAiPreset, undefined],
    ['selectStoryObjects', selectors.selectStoryObjects, []],
    ['selectObjectGroups', selectors.selectObjectGroups, []],
    ['selectMindMaps', selectors.selectMindMaps, []],
    ['selectCharacterInterviewsAll', selectors.selectCharacterInterviewsAll, {}],
    ['selectAllCharacters', selectors.selectAllCharacters, []],
    ['selectAllWorlds', selectors.selectAllWorlds, []],
    ['selectTotalWordCount', selectors.selectTotalWordCount, 0],
  ] as Array<[string, (state: RootState) => unknown, unknown]>)(
    '%s returns its empty value',
    (_name, select, empty) => {
      expect(select(stateWith(null))).toEqual(empty);
      expect(select(withoutProject)).toEqual(empty);
    },
  );
});

describe('looking up one entry among several', () => {
  const entries = [{ id: 'first' }, { id: 'second' }, { id: 'third' }];
  const state = stateWith({
    storyObjects: entries,
    mindMaps: entries,
    manuscript: entries,
    characterInterviews: { second: entries },
  });

  it.each([
    ['object', selectors.makeSelectObjectById],
    ['mind map', selectors.makeSelectMindMapById],
    ['section', selectors.makeSelectSectionById],
  ] as const)('%s: returns the requested one or nothing', (_name, factory) => {
    const select = factory();
    expect(select(state, 'second')).toBe(entries[1]);
    expect(select(state, 'unknown')).toBeUndefined();
  });

  it('returns no interviews for a character without any', () => {
    const select = selectors.makeSelectInterviewsByCharacter();
    expect(select(state, 'second')).toBe(entries);
    expect(select(state, 'first')).toEqual([]);
  });
});

describe('word count', () => {
  it('ignores repeated spaces, line breaks and empty sections', () => {
    const manuscript = [
      { content: '  One   two\n\nthree\t four ' },
      { content: '   ' },
      { content: '' },
      {},
      { content: 'five' },
    ];
    expect(selectors.selectTotalWordCount(stateWith({ manuscript }))).toBe(5);
  });
});

describe('AI options of a project', () => {
  const global = { provider: 'gemini', model: 'global', temperature: 0.7, maxTokens: 900 };
  const options = (data: unknown) => {
    const state = stateWith(data);
    return selectors.selectEffectiveAiOptions({
      ...state,
      settings: { ...state.settings, advancedAi: global },
    } as unknown as RootState);
  };

  it('keeps the global values the preset leaves open', () => {
    expect(options({ aiPreset: { enabled: true, model: 'own' } })).toEqual({
      ...global,
      model: 'own',
    });
  });

  it('accepts zero as a chosen temperature', () => {
    expect(options({ aiPreset: { enabled: true, temperature: 0 } }).temperature).toBe(0);
  });

  it.each([null, {}, { aiPreset: { enabled: false, model: 'own', temperature: 0 } }])(
    'uses the global values for %j',
    (data) => {
      expect(options(data)).toEqual(global);
      expect(selectors.selectEffectiveAiCreativity(stateWith(data))).toBe('Balanced');
    },
  );
});

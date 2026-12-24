/** QNBS-v3 (#480): two tabs share one localStorage; each store below is one tab. */
import { configureStore } from '@reduxjs/toolkit';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import featureFlagsReducer, {
  featureFlagsActions,
  featureFlagsPersistenceMiddleware,
} from '../../features/featureFlags/featureFlagsSlice';
import loraReducer, {
  adapterDeleted,
  adapterSaved,
  loadPersistedLoraState,
  loraPersistenceMiddleware,
} from '../../features/lora/loraSlice';
import type { LoraAdapter } from '../../features/lora/types';
import progressReducer, {
  progressTrackerActions,
  progressTrackerPersistenceMiddleware,
} from '../../features/progressTracker/progressTrackerSlice';
import commentsReducer, {
  sceneCommentsActions,
  sceneCommentsPersistenceMiddleware,
  selectAllComments,
} from '../../features/sceneComments/sceneCommentsSlice';
import type { SceneComment } from '../../types';

const openTab = () =>
  configureStore({
    reducer: {
      sceneComments: commentsReducer,
      progressTracker: progressReducer,
      featureFlags: featureFlagsReducer,
      lora: loraReducer,
    },
    middleware: (defaults) =>
      defaults().concat(
        sceneCommentsPersistenceMiddleware,
        progressTrackerPersistenceMiddleware,
        featureFlagsPersistenceMiddleware,
        loraPersistenceMiddleware,
      ),
  });

const comment = (id: string): SceneComment => ({
  id,
  sectionId: 's1',
  createdAt: 1,
  authorName: 'A',
  authorColor: '#000000',
  body: id,
  resolved: false,
  replies: [],
});
const ids = (tab: ReturnType<typeof openTab>) => selectAllComments(tab.getState()).map((c) => c.id);

describe('lists shared by two tabs', () => {
  beforeEach(() => localStorage.clear());

  it('keeps the comments of both tabs', () => {
    const [first, second] = [openTab(), openTab()];
    first.dispatch(sceneCommentsActions.addComment(comment('a')));
    second.dispatch(sceneCommentsActions.addComment(comment('b')));
    first.dispatch(sceneCommentsActions.addComment(comment('c')));
    expect(ids(openTab()).sort()).toEqual(['a', 'b', 'c']);
    expect(ids(first).sort()).toEqual(['a', 'b', 'c']);
  });

  it('does not bring back a comment the other tab deleted', () => {
    const first = openTab();
    first.dispatch(sceneCommentsActions.addComment(comment('a')));
    const second = openTab();
    first.dispatch(sceneCommentsActions.deleteComment('a'));
    second.dispatch(sceneCommentsActions.resolveComment('a'));
    second.dispatch(sceneCommentsActions.addComment(comment('b')));
    expect(ids(openTab())).toEqual(['b']);
  });

  it('adds up the words of both tabs and keeps each running session', () => {
    const [first, second] = [openTab(), openTab()];
    first.dispatch(progressTrackerActions.startSession(100));
    second.dispatch(progressTrackerActions.startSession(200));
    first.dispatch(progressTrackerActions.setDailyGoal(900));
    first.dispatch(progressTrackerActions.endSession({ currentWordCount: 150 }));
    second.dispatch(progressTrackerActions.endSession({ currentWordCount: 230 }));
    expect(openTab().getState().progressTracker).toMatchObject({
      totalWordsAllTime: 80,
      dailyGoalWords: 900,
      activeSession: null,
    });
  });

  it('keeps a feature the other tab switched on', () => {
    const [first, second] = [openTab(), openTab()];
    first.dispatch(featureFlagsActions.setEnableGlobalCopilot(true));
    second.dispatch(featureFlagsActions.setEnableLocalFirstSync(true));
    expect(second.getState().featureFlags).toMatchObject({
      enableGlobalCopilot: true,
      enableLocalFirstSync: true,
    });
  });

  it('keeps the LoRA adapters of both tabs and does not bring back a deleted one', () => {
    const adapter = (id: string) => ({ id, name: id, isActive: false }) as unknown as LoraAdapter;
    const [first, second] = [openTab(), openTab()];
    first.dispatch(adapterSaved(adapter('a')));
    second.dispatch(adapterSaved(adapter('b')));
    first.dispatch(adapterDeleted('a'));
    second.dispatch(adapterSaved(adapter('c')));
    expect(loadPersistedLoraState()?.adapters?.map((a) => a.id)).toEqual(['b', 'c']);
  });

  it.each(['not json', '[]', '{"comments":7}', '{"comments":[null]}', '{"comments":[{"id":"x"}]}'])(
    'replaces a damaged record: %s',
    (stored) => {
      const tab = openTab();
      localStorage.setItem('worldscript-scene-comments', stored);
      tab.dispatch(sceneCommentsActions.addComment(comment('a')));
      expect(ids(openTab())).toEqual(['a']);
    },
  );

  it('ignores damaged values of the other records but keeps the usable ones', () => {
    const tab = openTab();
    tab.dispatch(progressTrackerActions.startSession(100));
    localStorage.setItem(
      'worldscript-progress-tracker',
      '{"totalWordsAllTime":"100","dailyGoalWords":900}',
    );
    tab.dispatch(progressTrackerActions.endSession({ currentWordCount: 150 }));
    expect(tab.getState().progressTracker).toMatchObject({
      totalWordsAllTime: 50,
      dailyGoalWords: 900,
    });

    localStorage.setItem(
      'worldscript-feature-flags',
      '{"enableGlobalCopilot":"false","enableLocalFirstSync":true,"flagOfANewerVersion":true}',
    );
    tab.dispatch(featureFlagsActions.setEnableBinderResearch(true));
    expect(JSON.parse(localStorage.getItem('worldscript-feature-flags') ?? '')).toMatchObject({
      enableGlobalCopilot: false,
      enableLocalFirstSync: true,
      flagOfANewerVersion: true,
    });

    for (const stored of ['{"adapters":null}', '{"adapters":[null],"activeAdapterId":7}']) {
      localStorage.setItem('worldscript-lora', stored);
      tab.dispatch(adapterSaved({ id: 'a', name: 'a' } as unknown as LoraAdapter));
      expect(loadPersistedLoraState()).toMatchObject({
        adapters: [{ id: 'a' }],
        activeAdapterId: null,
      });
    }
  });

  it('applies a change the browser refused on top of what the other tab stored', () => {
    const first = openTab();
    first.dispatch(sceneCommentsActions.addComment(comment('x')));
    const second = openTab();
    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    first.dispatch(sceneCommentsActions.addComment(comment('a')));
    setItem.mockRestore();
    second.dispatch(sceneCommentsActions.deleteComment('x'));
    first.dispatch(sceneCommentsActions.addComment(comment('b')));
    expect(ids(openTab())).toEqual(['a', 'b']);
  });

  it('keeps the change in this tab when the browser stores nothing', () => {
    const tab = openTab();
    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    tab.dispatch(sceneCommentsActions.addComment(comment('a')));
    tab.dispatch(sceneCommentsActions.addComment(comment('b')));
    setItem.mockRestore();
    expect(ids(tab)).toEqual(['a', 'b']);
  });
});

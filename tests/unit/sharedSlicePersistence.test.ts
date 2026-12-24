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

const comment = (id: string) =>
  ({ id, sectionId: 's1', text: id, resolved: false, replies: [] }) as unknown as SceneComment;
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

  it.each(['not json', '[]', '{"comments":7}'])('replaces a damaged record: %s', (stored) => {
    const tab = openTab();
    localStorage.setItem('worldscript-scene-comments', stored);
    tab.dispatch(sceneCommentsActions.addComment(comment('a')));
    expect(ids(openTab())).toEqual(['a']);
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

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type RootState, setupStore } from '../../app/store';
import { projectActions } from '../../features/project/projectSlice';
import { importedProjectJsonSchema } from '../../services/projectImportSchema';
import { buildManuscriptText, buildProjectCopy } from '../../services/unsavedCopy';

function editedState(): RootState {
  const store = setupStore();
  store.dispatch(projectActions.updateTitle('Night train'));
  store.dispatch(
    projectActions.setManuscript([{ id: 'one', title: 'One', content: 'Only in memory.' }]),
  );
  return store.getState() as RootState;
}

describe('copies of unstored edits (#518)', () => {
  it('writes the title and every section as plain text', () => {
    const text = buildManuscriptText(editedState().project.present.data);
    expect(text).toMatch(/^Night train\n\n\nOne\n\nOnly in memory\./);
  });

  it('builds a project file this app accepts again, without reading storage', () => {
    const copy = JSON.parse(buildProjectCopy(editedState())) as {
      title: string;
      manuscript: { content?: string }[];
    };
    expect(importedProjectJsonSchema.safeParse(copy).success).toBe(true);
    expect(copy.title).toBe('Night train');
    expect(copy.manuscript[0]?.content).toBe('Only in memory.');
  });

  // QNBS-v3: after an update the old version's on-demand files can be gone, so the way out may not depend on any.
  it.each([
    'app/updateReload.ts',
    'app/storedStateTracker.ts',
    'app/persistedStateFlush.ts',
    'services/unsavedCopy.ts',
    'services/projectCanonicalEgress.ts',
    'components/ui/UnstoredEditsNotice.tsx',
    'components/ui/UpdateNotices.tsx',
    'components/ui/RecoveryNotice.tsx',
    'components/ui/RecoveryNoticeFrame.tsx',
  ])('%s loads nothing on demand', (file) => {
    expect(readFileSync(file, 'utf8')).not.toMatch(/\bimport\(/);
  });

  it('keeps the notice in the main bundle', () => {
    expect(readFileSync('App.tsx', 'utf8')).toMatch(/^import \{ UpdateNotices \} from/m);
  });
});

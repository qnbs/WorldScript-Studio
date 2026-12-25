import { type RefObject, useEffect } from 'react';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { selectProjectData } from '../features/project/projectSelectors';
import { projectActions } from '../features/project/projectSlice';
import type { ProjectMetaSlice, TranslateFn } from '../services/projectI18nRepair';
import { repairProjectI18nFields } from '../services/projectI18nRepair';

export interface ProjectBootstrapGateState {
  project: ProjectMetaSlice | null;
  isInitialLoad: boolean;
  isPortalActive: boolean;
  isI18nReady: boolean;
}

// QNBS-v3: pure guard, exported for direct unit testing — gates on isInitialLoad (not just isPortalActive) so a same-commit stale read of isPortalActive can't let a blank project auto-seed before the welcome portal shows.
export function shouldRunProjectBootstrap({
  project,
  isInitialLoad,
  isPortalActive,
  isI18nReady,
}: ProjectBootstrapGateState): boolean {
  return !isInitialLoad && !isPortalActive && isI18nReady && project !== null;
}

export interface UseProjectBootstrapEffectParams extends ProjectBootstrapGateState {
  // QNBS-v3: explicit portal intent controls one-time metadata seeding without persisting schema state.
  allowInitialMetadataSeed: boolean;
  /** Whether a fresh project was already filled. It belongs to the app, because the welcome portal can come back. */
  hasSeeded: RefObject<boolean>;
  t: TranslateFn;
}

/** Repairs raw-i18n-key project fields, or seeds a fresh blank project, once bootstrap has settled. */
export function useProjectBootstrapEffect({
  project,
  allowInitialMetadataSeed,
  isInitialLoad,
  isPortalActive,
  isI18nReady,
  hasSeeded,
  t,
}: UseProjectBootstrapEffectParams): void {
  const dispatch = useAppDispatch();

  useEffect(() => {
    // QNBS-v3: narrows project directly (not via the predicate's own return type) so the redundant post-check codecov flagged as dead code isn't needed.
    if (
      !project ||
      !shouldRunProjectBootstrap({
        project,
        isInitialLoad,
        isPortalActive,
        isI18nReady,
      })
    )
      return;

    const repair = repairProjectI18nFields(project, t, {
      seedInitialMetadata: allowInitialMetadataSeed && !hasSeeded.current,
    });
    if (allowInitialMetadataSeed) hasSeeded.current = true;
    if (repair) {
      if (repair.title !== undefined) dispatch(projectActions.updateTitle(repair.title));
      if (repair.logline !== undefined) dispatch(projectActions.updateLogline(repair.logline));
      if (repair.manuscript !== undefined)
        dispatch(projectActions.setManuscript(repair.manuscript));
    }
    // QNBS-v3: blank metadata is seeded only once for a fresh user; later empty strings remain user intent.
  }, [
    project,
    allowInitialMetadataSeed,
    isInitialLoad,
    isPortalActive,
    isI18nReady,
    hasSeeded,
    dispatch,
    t,
  ]);
}

interface ProjectBootstrapProps
  extends Pick<UseProjectBootstrapEffectParams, 'isI18nReady' | 'hasSeeded' | 't'> {
  app: Pick<
    UseProjectBootstrapEffectParams,
    'allowInitialMetadataSeed' | 'isInitialLoad' | 'isPortalActive'
  >;
}

/** Follows the project on its own, so that a typed letter does not render the whole app again (#1348). */
export function ProjectBootstrap({ app, ...rest }: ProjectBootstrapProps): null {
  useProjectBootstrapEffect({
    ...rest,
    allowInitialMetadataSeed: app.allowInitialMetadataSeed,
    isInitialLoad: app.isInitialLoad,
    isPortalActive: app.isPortalActive,
    project: useAppSelector(selectProjectData),
  });
  return null;
}

import type { PayloadAction } from '@reduxjs/toolkit';
import { v4 as uuidv4 } from 'uuid';
import type { StorySection } from '../../../types';
import type { ProjectSliceState } from '../projectState';

// QNBS-v3: Manuscript-section reducer cases extracted from projectSlice.
export const manuscriptReducers = {
  setManuscript: (state: ProjectSliceState, action: PayloadAction<StorySection[]>) => {
    state.data.manuscript = action.payload;
  },
  updateManuscriptSection: (
    state: ProjectSliceState,
    action: PayloadAction<{ id: string; changes: Partial<StorySection> }>,
  ) => {
    const index = state.data.manuscript.findIndex((s) => s.id === action.payload.id);
    if (index !== -1) {
      const section = state.data.manuscript[index];
      if (section) {
        const { sceneLocationId, ...rest } = action.payload.changes;
        Object.assign(section, rest);
        // QNBS-v3: delete sceneLocationId on explicit undefined so clearing never stores a sentinel or undefined key.
        if ('sceneLocationId' in action.payload.changes) {
          if (sceneLocationId === undefined) {
            delete section.sceneLocationId;
          } else {
            section.sceneLocationId = sceneLocationId;
          }
        }
      }
    }
  },
  addManuscriptSection: (
    state: ProjectSliceState,
    // QNBS-v3: honor the full section payload (act/color/status/summary/position) instead of
    // dropping everything but `title`. Callers (e.g. add-scene-to-act) need `act` applied
    // atomically on the new section — the old signature forced a fragile setTimeout guess.
    action: PayloadAction<
      { index?: number } & { title: string } & Partial<Omit<StorySection, 'id'>>
    >,
  ) => {
    const { index, ...rest } = action.payload;
    const newSection: StorySection = {
      id: uuidv4(),
      content: '',
      ...rest,
    };
    if (index !== undefined) {
      state.data.manuscript.splice(index, 0, newSection);
    } else {
      state.data.manuscript.push(newSection);
    }
  },
  deleteManuscriptSection: (state: ProjectSliceState, action: PayloadAction<string>) => {
    state.data.manuscript = state.data.manuscript.filter((s) => s.id !== action.payload);
  },
  // QNBS-v3: Tastatur-/Button-Reihenfolge im Scene Board pro Akt — ohne DnD-only-Zwang.
  moveManuscriptSectionWithinAct: (
    state: ProjectSliceState,
    action: PayloadAction<{ id: string; direction: 'up' | 'down' }>,
  ) => {
    const { id, direction } = action.payload;
    const ms = state.data.manuscript;
    const idx = ms.findIndex((s) => s.id === id);
    if (idx === -1) return;
    const act = ms[idx]?.act ?? 1;
    const indicesInAct: number[] = [];
    for (let i = 0; i < ms.length; i++) {
      const s = ms[i];
      if (s && (s.act ?? 1) === act) indicesInAct.push(i);
    }
    const posInAct = indicesInAct.indexOf(idx);
    if (posInAct === -1) return;
    const targetPosInAct = posInAct + (direction === 'up' ? -1 : 1);
    if (targetPosInAct < 0 || targetPosInAct >= indicesInAct.length) return;
    const j = indicesInAct[targetPosInAct];
    if (j === undefined) return;
    const next = [...ms];
    const a = next[idx];
    const b = next[j];
    if (!a || !b) return;
    next[idx] = b;
    next[j] = a;
    state.data.manuscript = next;
  },
};

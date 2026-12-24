/**
 * LoRA Fine-Tuning Redux Slice
 * QNBS-v3: State machine for the personalized writer-style model module (v2.0-alpha).
 *          Follows proForgeSlice.ts patterns exactly. NOT wrapped with redux-undo.
 */

import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import {
  createSharedSlicePersistence,
  isRecord,
  keepMatching,
  parseRecord,
} from '../sharedSlicePersistence';
import type {
  DatasetEntry,
  LoraActiveView,
  LoraAdapter,
  LoraState,
  LoraWizardStep,
  PresetId,
  StyleConsistencyReport,
  TrainingRun,
  TrainingStatus,
} from './types';
import { HYPERPARAM_PRESETS } from './types';

// ---------------------------------------------------------------------------
// Initial State
// ---------------------------------------------------------------------------

const initialState: LoraState = {
  adapters: [],
  activeAdapterId: null,
  currentRun: null,
  runHistory: [],
  datasets: {},
  isBuilding: false,
  isMerging: false,
  isEvaluating: false,
  activeView: 'library',
  wizardStep: 'model',
  selectedPresetId: 'writer-style-light',
  selectedBaseModel: '',
  error: null,
  lastEvaluation: null,
  onboardingDismissed: false,
};

// ---------------------------------------------------------------------------
// Slice
// ---------------------------------------------------------------------------

const loraSlice = createSlice({
  name: 'lora',
  initialState,
  reducers: {
    /** Another tab has stored newer adapters, runs or choices. */
    takeOverStored(state, action: PayloadAction<Partial<LoraState>>) {
      return { ...state, ...action.payload };
    },

    // -----------------------------------------------------------------------
    // Navigation
    // -----------------------------------------------------------------------

    setActiveView(state, action: PayloadAction<LoraActiveView>) {
      state.activeView = action.payload;
    },

    setWizardStep(state, action: PayloadAction<LoraWizardStep>) {
      state.wizardStep = action.payload;
    },

    setSelectedPreset(state, action: PayloadAction<PresetId>) {
      state.selectedPresetId = action.payload;
      const preset = HYPERPARAM_PRESETS.find((p) => p.id === action.payload);
      if (preset) {
        // Auto-populate wizard defaults when preset changes
        state.error = null;
      }
    },

    setSelectedBaseModel(state, action: PayloadAction<string>) {
      state.selectedBaseModel = action.payload;
    },

    setError(state, action: PayloadAction<string | null>) {
      state.error = action.payload;
    },

    clearError(state) {
      state.error = null;
    },

    // QNBS-v3: centralized onboarding-seen state (was component-level localStorage) — persisted.
    dismissOnboarding(state) {
      state.onboardingDismissed = true;
    },

    // -----------------------------------------------------------------------
    // Adapter management
    // -----------------------------------------------------------------------

    adaptersLoaded(state, action: PayloadAction<LoraAdapter[]>) {
      state.adapters = action.payload;
      state.activeAdapterId = action.payload.find((a) => a.isActive)?.id ?? state.activeAdapterId;
    },

    adapterSaved(state, action: PayloadAction<LoraAdapter>) {
      const idx = state.adapters.findIndex((a) => a.id === action.payload.id);
      if (idx >= 0) {
        state.adapters[idx] = action.payload;
      } else {
        state.adapters.push(action.payload);
      }
    },

    adapterDeleted(state, action: PayloadAction<string>) {
      state.adapters = state.adapters.filter((a) => a.id !== action.payload);
      if (state.activeAdapterId === action.payload) {
        state.activeAdapterId = null;
      }
    },

    setActiveAdapter(state, action: PayloadAction<string | null>) {
      state.activeAdapterId = action.payload;
      // Update isActive flag on all adapters
      for (const adapter of state.adapters) {
        adapter.isActive = adapter.id === action.payload;
      }
    },

    adapterMerged(state, action: PayloadAction<LoraAdapter>) {
      const idx = state.adapters.findIndex((a) => a.id === action.payload.id);
      if (idx >= 0) {
        state.adapters[idx] = { ...action.payload, status: 'merged' };
      }
      state.isMerging = false;
    },

    setIsMerging(state, action: PayloadAction<boolean>) {
      state.isMerging = action.payload;
    },

    // -----------------------------------------------------------------------
    // Dataset
    // -----------------------------------------------------------------------

    setIsBuilding(state, action: PayloadAction<boolean>) {
      state.isBuilding = action.payload;
    },

    datasetBuilt(state, action: PayloadAction<{ projectId: string; entries: DatasetEntry[] }>) {
      state.datasets[action.payload.projectId] = action.payload.entries;
      state.isBuilding = false;
    },

    datasetCleared(state, action: PayloadAction<string>) {
      delete state.datasets[action.payload];
    },

    // -----------------------------------------------------------------------
    // Training
    // -----------------------------------------------------------------------

    trainingStarted(
      state,
      action: PayloadAction<
        Pick<TrainingRun, 'id' | 'projectId' | 'baseModelId' | 'presetId' | 'totalEpochs'>
      >,
    ) {
      const run: TrainingRun = {
        ...action.payload,
        status: 'training',
        progressPercent: 0,
        currentEpoch: 0,
        currentLoss: 0,
        lossHistory: [],
        startedAt: Date.now(),
      };
      state.currentRun = run;
      state.error = null;
    },

    trainingProgress(
      state,
      action: PayloadAction<{
        progressPercent: number;
        currentEpoch: number;
        currentLoss: number;
      }>,
    ) {
      if (!state.currentRun) return;
      state.currentRun.progressPercent = action.payload.progressPercent;
      state.currentRun.currentEpoch = action.payload.currentEpoch;
      state.currentRun.currentLoss = action.payload.currentLoss;
      state.currentRun.lossHistory = [...state.currentRun.lossHistory, action.payload.currentLoss];
    },

    trainingStatusChanged(state, action: PayloadAction<TrainingStatus>) {
      if (!state.currentRun) return;
      state.currentRun.status = action.payload;
    },

    trainingCompleted(state, action: PayloadAction<{ outputAdapterId: string }>) {
      if (!state.currentRun) return;
      state.currentRun.status = 'completed';
      state.currentRun.progressPercent = 100;
      state.currentRun.completedAt = Date.now();
      state.currentRun.outputAdapterId = action.payload.outputAdapterId;
      state.runHistory = [state.currentRun, ...state.runHistory].slice(0, 20);
      state.currentRun = null;
    },

    trainingFailed(state, action: PayloadAction<string>) {
      if (!state.currentRun) return;
      state.currentRun.status = 'failed';
      state.currentRun.errorMessage = action.payload;
      state.runHistory = [state.currentRun, ...state.runHistory].slice(0, 20);
      state.currentRun = null;
      state.error = action.payload;
    },

    trainingAborted(state) {
      if (!state.currentRun) return;
      state.currentRun.status = 'aborted';
      state.runHistory = [state.currentRun, ...state.runHistory].slice(0, 20);
      state.currentRun = null;
    },

    // QNBS-v3: dispatched synchronously before abortTrainingThunk awaits confirmation — see TrainingRun.cancellationRequested for why startTrainingThunk needs this to classify its own rejection.
    trainingCancellationRequested(state) {
      if (!state.currentRun) return;
      state.currentRun.cancellationRequested = true;
    },

    // QNBS-v3: dispatched when the native abort call errors OR resolves without confirming it actually stopped a process for this run — either way, a leaked cancellationRequested:true would misclassify the run's later genuine failure as a user abort instead of a real error.
    trainingCancellationNotConfirmed(state) {
      if (!state.currentRun) return;
      state.currentRun.cancellationRequested = false;
    },

    // -----------------------------------------------------------------------
    // Evaluation
    // -----------------------------------------------------------------------

    setIsEvaluating(state, action: PayloadAction<boolean>) {
      state.isEvaluating = action.payload;
    },

    evaluationCompleted(state, action: PayloadAction<StyleConsistencyReport>) {
      state.lastEvaluation = action.payload;
      state.isEvaluating = false;
    },

    // -----------------------------------------------------------------------
    // Hydration (persistence restore)
    // -----------------------------------------------------------------------

    hydrateLoraState(state, action: PayloadAction<Partial<LoraState>>) {
      return { ...state, ...action.payload };
    },
  },
});

export const loraActions = loraSlice.actions;
export const {
  setActiveView,
  setWizardStep,
  setSelectedPreset,
  setSelectedBaseModel,
  setError,
  clearError,
  dismissOnboarding,
  adaptersLoaded,
  adapterSaved,
  adapterDeleted,
  setActiveAdapter,
  adapterMerged,
  setIsMerging,
  setIsBuilding,
  datasetBuilt,
  datasetCleared,
  trainingStarted,
  trainingProgress,
  trainingStatusChanged,
  trainingCompleted,
  trainingFailed,
  trainingAborted,
  trainingCancellationRequested,
  trainingCancellationNotConfirmed,
  setIsEvaluating,
  evaluationCompleted,
  hydrateLoraState,
} = loraSlice.actions;

export default loraSlice.reducer;

// ---------------------------------------------------------------------------
// Persistence middleware (localStorage key: 'worldscript-lora')
// ---------------------------------------------------------------------------

const LORA_STORAGE_KEY = 'worldscript-lora';

const hasId = (value: unknown): boolean => isRecord(value) && typeof value['id'] === 'string';

/** The usable part of a stored record; anything else keeps the value of this tab. */
function usableStoredLora(stored: Record<string, unknown>): Partial<LoraState> {
  const { activeAdapterId, ...rest } = stored;
  const usable = keepMatching(rest, initialState);
  for (const list of ['adapters', 'runHistory']) {
    const entries = usable[list];
    if (Array.isArray(entries) && !entries.every(hasId)) delete usable[list];
  }
  if (activeAdapterId === null || typeof activeAdapterId === 'string') {
    usable['activeAdapterId'] = activeAdapterId;
  }
  return usable as Partial<LoraState>;
}

export const loraPersistenceMiddleware = createSharedSlicePersistence({
  name: 'lora',
  read: () => localStorage.getItem(LORA_STORAGE_KEY),
  takeOver: (stored) => {
    const parsed = parseRecord(stored);
    return parsed ? loraSlice.actions.takeOverStored(usableStoredLora(parsed)) : null;
  },
  write: (state) => {
    const { lora } = state as { lora: LoraState };
    const toPersist: Partial<LoraState> = {
      adapters: lora.adapters,
      activeAdapterId: lora.activeAdapterId,
      runHistory: lora.runHistory,
      selectedPresetId: lora.selectedPresetId,
      selectedBaseModel: lora.selectedBaseModel,
      onboardingDismissed: lora.onboardingDismissed,
    };
    localStorage.setItem(LORA_STORAGE_KEY, JSON.stringify(toPersist));
  },
  skip: (type) => type.includes('trainingProgress'),
});

export function loadPersistedLoraState(): Partial<LoraState> | null {
  try {
    const raw = localStorage.getItem(LORA_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<LoraState>;
  } catch {
    return null;
  }
}

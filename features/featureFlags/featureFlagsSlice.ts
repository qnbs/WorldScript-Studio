import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { DUCKDB_ANALYTICS_AVAILABLE } from '../../services/duckdb/duckdbAvailability';
import { createSharedSlicePersistence, keepMatching, parseRecord } from '../sharedSlicePersistence';
import { loadFeatureFlags, saveFeatureFlags } from './featureFlagsStorage';

export interface FeatureFlagsState {
  // QNBS-v3: enableCodexAutoTracking promoted to permanent core behaviour (v1.20).
  // QNBS-v3: enableCrossProjectSearch promoted to permanent core behaviour (v1.8).
  // QNBS-v3: enablePlotBoardV2 retired — v1 board removed in v1.6; flag had no effect.
  // QNBS-v3: enableCloudSync retired — Cloud Sync UI is not yet built; the toggle was a no-op.
  /** Story Bible Light: graph edges + consistency hints in Codex (default: true). */
  enableStoryBibleAdvanced: boolean;
  /** Research binder sidebar in Manuscript (default: true). */
  enableBinderResearch: boolean;
  /** Guided compile wizard on Export view (default: true). */
  enableCompileWizard: boolean;
  /** Experimental: Project health insights from dashboard (default: true). */
  enableProjectHealthScore: boolean;
  /** Experimental: About-page runtime diagnostics (default: true). */
  enableAppHealthPanel: boolean;
  /** DuckDB-WASM analytics side-car: OPFS-backed query engine for dashboards (default: true). */
  enableDuckDbAnalytics: boolean;
  /** Story Objects & Groups inventory view — v1.7 Bibisco-depth feature (default: true). */
  enableObjectsGroups: boolean;
  /** Enhanced Mind Maps — SVG canvas, 5 node shapes, entity linking (default: true). */
  enableMindMaps: boolean;
  /** Character Interviews v2 — archetype-based AI interview sessions (default: true). */
  enableCharacterInterviews: boolean;
  /** RTL layout foundation — sets html[dir]=rtl for manual testing; gated until RTL locales land (default: false). */
  enableRtlLayout: boolean;
  /** LoRA adapter inference — load .safetensors adapters for local WebLLM models (default: true). */
  enableLoraAdapters: boolean;
  /** Plugin system v0.1 — ESM-based extensions with sandboxed capability API (default: true). */
  enablePluginSystem: boolean;
  /** Voice Full Support — opt-in voice command, dictation and audio navigation (default: false — requires browser mic permission). */
  enableVoiceSupport: boolean;
  /** ProForge Ultimate Author Pipeline — agentic 8-stage manuscript pipeline (default: false — experimental, token-heavy multi-agent run; user opt-in). */
  enableProForge: boolean;
  /** IDB at-rest encryption — AES-256-GCM passphrase-derived key for all manuscript stores (default: true). */
  enableIdbAtRestEncryption: boolean;
  /** Voice WASM engines — local Whisper STT + Silero VAD via ONNX; no cloud audio routing (default: false — ~57 MB Whisper download, explicit opt-in). */
  enableVoiceWasm: boolean;
  /** Adaptive AI Engine — runtime device profiler + automatic backend/model selection (default: true). */
  enableAdaptiveAiEngine: boolean;
  /** Compute Shaders — custom WGSL kernels for RAG, plot-board, voice preprocessing (default: true). */
  enableComputeShaders: boolean;
  /** WorkerBus v2 — unified worker orchestration backbone (default: true). */
  enableWorkerBusV2: boolean;
  /** Rust Compute qualification path — no production caller yet (default: false). */
  enableRustCompute: boolean;
  /** Global AI Copilot — beginner-friendly, context-aware, local-first in-app live assistant (default: false — ambient AI, user opt-in). */
  enableGlobalCopilot: boolean;
  /** Local-First sync (shadow) — mirror the project into a Yjs doc + y-indexeddb; Redux stays SoT (default: false). */
  enableLocalFirstSync: boolean;
  /** Experimental: attempt a direct browser→Ollama connection in the web/PWA build, opt-in and unsupported (default: false — see ADR-0017). */
  enableBrowserOllama: boolean;
}

// QNBS-v3: exported so featureCatalog.ts can DERIVE each entry's defaultOn from this single source,
// instead of hand-keying it (which drifted: catalog said false while the slice said true for ~12 flags).
export const defaultFeatureFlagsState: FeatureFlagsState = {
  // QNBS-v3: flags default on so new installs get the full feature set immediately, EXCEPT the
  // user-opt-in set (RTL, voice, voice-WASM, ProForge, Rust qualification, global copilot,
  // local-first sync, and browser Ollama).
  enableStoryBibleAdvanced: true,
  enableBinderResearch: true,
  enableCompileWizard: true,
  enableProjectHealthScore: true,
  enableAppHealthPanel: true,
  enableDuckDbAnalytics: true,
  enableObjectsGroups: true,
  enableMindMaps: true,
  enableCharacterInterviews: true,
  // QNBS-v3: RTL stays off — ar/he locales are stubs only; enabling RTL without content breaks layout
  enableRtlLayout: false,
  enableLoraAdapters: true,
  enablePluginSystem: true,
  // QNBS-v3: voice off by default — requires browser permission + optional WASM download; user opt-in
  enableVoiceSupport: false,
  // QNBS-v3: ProForge off by default — experimental agentic 8-stage pipeline with significant
  // token cost + loop risk; too heavy for a first-run default, so it's user opt-in (Settings → Experimental).
  enableProForge: false,
  enableIdbAtRestEncryption: true,
  // QNBS-v3: voice WASM off by default — ~57 MB Whisper model download; requires explicit opt-in
  enableVoiceWasm: false,
  enableAdaptiveAiEngine: true,
  enableComputeShaders: true,
  enableWorkerBusV2: true,
  // QNBS-v3: keep the proof-only native wrappers opt-in until a production caller is wired and validated.
  enableRustCompute: false,
  // QNBS-v3: global copilot off by default — ambient AI; user opt-in per privacy preference
  enableGlobalCopilot: false,
  // QNBS-v3: local-first sync off by default — experimental shadow projection (B1.1); Redux stays SoT
  enableLocalFirstSync: false,
  // QNBS-v3 (ADR-0017): off by default — direct browser→Ollama fetch only works if the user has
  // separately configured their own server's OLLAMA_ORIGINS; unsupported/advanced opt-in.
  enableBrowserOllama: false,
};

const loadFeatureFlagsState = (): FeatureFlagsState => {
  try {
    const stored = loadFeatureFlags();

    if (!stored) {
      return defaultFeatureFlagsState;
    }

    const parsed = JSON.parse(stored) as Partial<FeatureFlagsState>;
    return { ...defaultFeatureFlagsState, ...parsed };
  } catch {
    return defaultFeatureFlagsState;
  }
};

const initialState: FeatureFlagsState = loadFeatureFlagsState();

const featureFlagsSlice = createSlice({
  name: 'featureFlags',
  initialState,
  reducers: {
    setFeatureFlags(_state, action: PayloadAction<FeatureFlagsState>) {
      return action.payload;
    },
    setEnableStoryBibleAdvanced(state, action: PayloadAction<boolean>) {
      state.enableStoryBibleAdvanced = action.payload;
    },
    setEnableBinderResearch(state, action: PayloadAction<boolean>) {
      state.enableBinderResearch = action.payload;
    },
    setEnableCompileWizard(state, action: PayloadAction<boolean>) {
      state.enableCompileWizard = action.payload;
    },
    setEnableProjectHealthScore(state, action: PayloadAction<boolean>) {
      state.enableProjectHealthScore = action.payload;
    },
    setEnableAppHealthPanel(state, action: PayloadAction<boolean>) {
      state.enableAppHealthPanel = action.payload;
    },
    setEnableDuckDbAnalytics(state, action: PayloadAction<boolean>) {
      state.enableDuckDbAnalytics = action.payload;
    },
    setEnableObjectsGroups(state, action: PayloadAction<boolean>) {
      state.enableObjectsGroups = action.payload;
    },
    setEnableMindMaps(state, action: PayloadAction<boolean>) {
      state.enableMindMaps = action.payload;
    },
    setEnableCharacterInterviews(state, action: PayloadAction<boolean>) {
      state.enableCharacterInterviews = action.payload;
    },
    setEnableRtlLayout(state, action: PayloadAction<boolean>) {
      state.enableRtlLayout = action.payload;
    },
    setEnableLoraAdapters(state, action: PayloadAction<boolean>) {
      state.enableLoraAdapters = action.payload;
    },
    setEnablePluginSystem(state, action: PayloadAction<boolean>) {
      state.enablePluginSystem = action.payload;
    },
    setEnableVoiceSupport(state, action: PayloadAction<boolean>) {
      state.enableVoiceSupport = action.payload;
    },
    setEnableProForge(state, action: PayloadAction<boolean>) {
      state.enableProForge = action.payload;
    },
    setEnableIdbAtRestEncryption(state, action: PayloadAction<boolean>) {
      state.enableIdbAtRestEncryption = action.payload;
    },
    setEnableVoiceWasm(state, action: PayloadAction<boolean>) {
      state.enableVoiceWasm = action.payload;
    },
    setEnableAdaptiveAiEngine(state, action: PayloadAction<boolean>) {
      state.enableAdaptiveAiEngine = action.payload;
    },
    setEnableComputeShaders(state, action: PayloadAction<boolean>) {
      state.enableComputeShaders = action.payload;
    },
    setEnableWorkerBusV2(state, action: PayloadAction<boolean>) {
      state.enableWorkerBusV2 = action.payload;
    },
    setEnableRustCompute(state, action: PayloadAction<boolean>) {
      state.enableRustCompute = action.payload;
    },
    setEnableGlobalCopilot(state, action: PayloadAction<boolean>) {
      state.enableGlobalCopilot = action.payload;
    },
    setEnableLocalFirstSync(state, action: PayloadAction<boolean>) {
      state.enableLocalFirstSync = action.payload;
    },
    setEnableBrowserOllama(state, action: PayloadAction<boolean>) {
      state.enableBrowserOllama = action.payload;
    },
  },
});

export const featureFlagsActions = featureFlagsSlice.actions;
export const selectFeatureFlags = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags;
export const selectEnableStoryBibleAdvanced = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableStoryBibleAdvanced;
export const selectEnableBinderResearch = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableBinderResearch;
export const selectEnableCompileWizard = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableCompileWizard;
export const selectEnableProjectHealthScore = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableProjectHealthScore;
export const selectEnableAppHealthPanel = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableAppHealthPanel;
// QNBS-v3 (#716): a build without DuckDB analytics reads the flag as off, whatever is stored.
export const selectEnableDuckDbAnalytics = (state: { featureFlags: FeatureFlagsState }) =>
  DUCKDB_ANALYTICS_AVAILABLE && state.featureFlags.enableDuckDbAnalytics;
export const selectEnableObjectsGroups = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableObjectsGroups;
export const selectEnableMindMaps = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableMindMaps;
export const selectEnableCharacterInterviews = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableCharacterInterviews;
export const selectEnableRtlLayout = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableRtlLayout;
export const selectEnableLoraAdapters = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableLoraAdapters;
export const selectEnablePluginSystem = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enablePluginSystem;
export const selectEnableVoiceSupport = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableVoiceSupport;
export const selectEnableProForge = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableProForge;
export const selectEnableIdbAtRestEncryption = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableIdbAtRestEncryption;
export const selectEnableVoiceWasm = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableVoiceWasm;
export const selectEnableAdaptiveAiEngine = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableAdaptiveAiEngine;
export const selectEnableComputeShaders = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableComputeShaders;
export const selectEnableWorkerBusV2 = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableWorkerBusV2;
export const selectEnableRustCompute = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableRustCompute;
export const selectEnableGlobalCopilot = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableGlobalCopilot;
export const selectEnableLocalFirstSync = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableLocalFirstSync;
export const selectEnableBrowserOllama = (state: { featureFlags: FeatureFlagsState }) =>
  state.featureFlags.enableBrowserOllama;

export const featureFlagsPersistenceMiddleware = createSharedSlicePersistence({
  name: 'featureFlags',
  read: loadFeatureFlags,
  takeOver: (stored) => {
    const parsed = parseRecord(stored);
    return parsed
      ? featureFlagsActions.setFeatureFlags({
          ...defaultFeatureFlagsState,
          ...keepMatching(parsed, defaultFeatureFlagsState),
        })
      : null;
  },
  write: (state) => {
    const { featureFlags } = state as { featureFlags: FeatureFlagsState };
    if (!saveFeatureFlags(featureFlags)) throw new Error('Feature flags were not stored');
  },
});

export default featureFlagsSlice.reducer;

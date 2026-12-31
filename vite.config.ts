import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { visualizer } from 'rollup-plugin-visualizer';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { GITHUB_PAGES_BASE, isTauriBuild, resolveViteBase } from './config/resolveViteBase';

const isAnalyze = process.env['ANALYZE'] === 'true';

const deployBase = resolveViteBase();
const isTauri = isTauriBuild();

const FIRST_PARTY_CHUNK_RULES: ReadonlyArray<readonly [string, string]> = [
  ['features/sceneRehearsal/webgl2StageRenderer', 'scene-rehearsal-3d'],
  ['components/manuscript/SceneRehearsalModal', 'scene-rehearsal'],
  ['features/sceneRehearsal/stageModel', 'scene-rehearsal'],
  ['components/scene-board/', 'plot-board'],
  ['SceneBoardView', 'plot-board'],
  ['services/voice/wasmSttEngine', 'vendor-voice-wasm'],
  ['services/voice/sileroVadEngine', 'vendor-voice-wasm'],
  ['features/lora/', 'lora-feature'],
  ['components/lora/', 'lora-feature'],
  ['services/lora/', 'lora-feature'],
  ['workers/plugin.worker', 'plugin-worker'],
];

type ChunkRules = ReadonlyArray<readonly [chunk: string, ...paths: string[]]>;

/** The first rule with a path that the module contains; the order matters. */
const chunkFor = (id: string, rules: ChunkRules): string | undefined =>
  rules.find(([, ...paths]) => paths.some((path) => id.includes(path)))?.[0];

// QNBS-v3: the heavy AI runtimes (WebLLM 4-5 MB, Transformers.js 1 MB, ONNX 0.5 MB) stay lazy chunks of their own. They MUST come before the ai-core catch-all, or packages/ai-core/node_modules/* ends up in the precached vendor-ai-core chunk (CodeAnt PR #130).
const WORKSPACE_CHUNK_RULES: ChunkRules = [
  ['vendor-webllm', 'packages/ai-core/src/vendor-webllm'],
  ['vendor-transformers', 'packages/ai-core/src/vendor-transformers'],
  ['vendor-onnx', 'packages/ai-core/src/vendor-onnx'],
  ['vendor-webllm', '.pnpm/@mlc-ai+web-llm', 'node_modules/@mlc-ai/web-llm'],
  ['vendor-onnx', '.pnpm/onnxruntime-web', 'node_modules/onnxruntime-web'],
  [
    'vendor-transformers',
    '.pnpm/@huggingface+transformers',
    'node_modules/@huggingface/transformers',
  ],
  ['vendor-ai-core', 'packages/ai-core', '.pnpm/@domain+ai-core'],
  ['collaboration-vendor', 'packages/collab-transport'],
  ['worker-bus', 'packages/worker-bus'],
  ['ui-vendor', 'packages/ui'],
];

const VENDOR_CHUNK_RULES: ChunkRules = [
  ['react-vendor', '/react-dom/', '/react/'],
  ['redux-vendor', '@reduxjs', '/react-redux/', '/redux-undo/'],
  ['ai-vendor', '@google/genai'],
  ['ai-sdk-vendor', 'node_modules/ai/', '@ai-sdk/'],
  ['collaboration-vendor', 'y-webrtc', 'yjs'],
  ['interaction-vendor', '@dnd-kit', '/dnd-kit/'],
  ['data-vendor', 'recharts', 'react-force-graph-2d'],
  ['export-vendor-pdf', '/jspdf/'],
  ['export-vendor-docx-ebook', '/docx/', '/jszip/', 'mammoth'],
  // QNBS-v3: about 2 MB compressed, so it has its own chunk that the offline cache leaves out.
  ['vendor-duckdb', '@duckdb/duckdb-wasm'],
];

const MODULE_PRELOAD_EXCLUDED_RE =
  /ai-vendor|ai-sdk-vendor|export-vendor|data-vendor|collaboration-vendor|plot-board|canvas-vendor|vendor-duckdb|vendor-ai-onnx|vendor-webllm|vendor-onnx|vendor-transformers|vendor-voice-wasm|vendor-ai-core|scene-rehearsal|SceneRehearsalModal|webgl2StageRenderer|webgl2GlobeRenderer|webgl2Canvas|WorldAtlasExplorerModal/;

// QNBS-v3 (#1561): exported so unit tests verify optional 2D/3D rehearsal chunks are never speculatively modulePreloaded.
export function filterModulePreloadDependencies(_filename: string, deps: string[]): string[] {
  return deps.filter((d) => !MODULE_PRELOAD_EXCLUDED_RE.test(d));
}

// QNBS-v3 (#1561): route lazy first-party feature chunks cleanly outside manualChunks to keep vite.config complexity down.
function resolveFirstPartyFeatureChunk(id: string): string | undefined {
  return FIRST_PARTY_CHUNK_RULES.find(([pattern]) => id.includes(pattern))?.[1];
}

export default defineConfig({
  base: deployBase,

  // Default dependency crawl uses every *.html under the repo; reports (Playwright, Storybook, etc.) are not app entries and can break `vite dev`.
  optimizeDeps: {
    entries: [path.resolve(__dirname, 'index.html')],
  },

  server: {
    port: 3000,
    // QNBS-v3: Default to loopback for security; opt-in to 0.0.0.0 via VITE_DEV_HOST for Codespaces.
    host: process.env['VITE_DEV_HOST'] || '127.0.0.1',
  },

  preview: {
    port: 4173,
    host: process.env['VITE_DEV_HOST'] || '127.0.0.1',
  },

  plugins: [
    tailwindcss(),
    react(),
    {
      name: 'worldscript-deploy-base-html',
      transformIndexHtml(html) {
        if (deployBase === GITHUB_PAGES_BASE) return html;
        // QNBS-v3: only rewrite app-relative paths (preceded by quote/space), so full addresses like https://qnbs.github.io/WorldScript-Studio/ survive when deployBase is './'.
        return html.replace(/(?<=["'\s])\/WorldScript-Studio\//g, deployBase);
      },
    },
    VitePWA({
      // register-sw.ts handles manual registration
      injectRegister: false,
      registerType: 'prompt',
      // public/sw.js is preserved; VitePWA only injects the precache manifest list
      strategies: 'injectManifest',
      srcDir: 'public',
      filename: 'sw.js',
      // QNBS-v3: inlineDynamicImports: false prevents dynamic imports from being inlined into the SW bundle
      // (Workbox 7.x uses this property; VitePWA will warn but it's the correct option)
      injectManifest: {
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        globPatterns: [
          '**/*.{js,css,html,svg,ico,woff,woff2,png,webp}',
          'community-templates/**/*.json',
          'locales/**/bundle.json',
        ],
        // QNBS-v3: Exclude heavy optional chunks from SW precache — loaded lazily when flag=on.
        // vendor-ai-core is now the small orchestration layer and can be precached.
        globIgnores: [
          '**/vendor-duckdb*',
          '**/vendor-webllm*',
          '**/vendor-onnx*',
          '**/vendor-transformers*',
          '**/vendor-voice-wasm*',
          // QNBS-v3 (#1561): optional WebGL2 scene rehearsal renderer loads only on explicit 3D request, never in default PWA precache.
          '**/scene-rehearsal-3d*',
          '**/webgl2StageRenderer*',
          '**/webgl2GlobeRenderer*',
          '**/webgl2Canvas*',
          '**/*.wasm',
          // QNBS-v3 (F-09): self-hosted duckdb-wasm *.worker.js (scripts/copy-duckdb-assets.mjs) matches the **/*.js allowlist above unlike the already-excluded *.wasm — exclude explicitly, same feature-flag-gated reasoning as vendor-duckdb*.
          '**/duckdb/**',
          // QNBS-v3 (#1272): worker bundles load on demand (DuckDB, inference, WebLLM, plugins); precaching them would add megabytes to every install.
          '**/worker-*',
          // Install-dialog screenshots are fetched by the browser from the network when it shows the install prompt; they are never needed offline.
          '**/screenshots/**',
          // Only link previews of other sites load it.
          'og-image.png',
        ],
      },
      // Manifest bereits in public/manifest.json eingebunden
      manifest: false,
    }),
    ...(isAnalyze
      ? [
          visualizer({
            open: process.env['CI'] !== 'true',
            filename: 'dist/bundle-analysis.html',
            gzipSize: true,
            brotliSize: true,
          }),
        ]
      : []),
  ],

  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
      // QNBS-v3: @huggingface/transformers (transformers.js v3) lives in packages/ai-core; Rolldown
      // can't hoist it from a nested workspace node_modules. Alias mirrors the vitest.config.ts fix.
      // v3 ships a bundled web entry at dist/transformers.web.js (no src/ in the published package).
      '@huggingface/transformers': path.resolve(
        __dirname,
        './packages/ai-core/node_modules/@huggingface/transformers/dist/transformers.web.js',
      ),
      // QNBS-v3: B-3 vendor fork — resolve @domain/collab-transport to the workspace package source
      '@domain/collab-transport': path.resolve(
        __dirname,
        './packages/collab-transport/src/index.ts',
      ),
      // QNBS-v3: WorkerBus v2 — resolve workspace package for production builds (mirrors vitest alias)
      '@domain/worker-bus': path.resolve(__dirname, './packages/worker-bus/src/index.ts'),
      // QNBS-v3: Wave 1 DesktopPlatform contract — resolve workspace package for production builds (mirrors vitest alias)
      '@domain/desktop-contracts': path.resolve(
        __dirname,
        './packages/desktop-contracts/src/index.ts',
      ),
    },
  },

  // QNBS-v3 (#1272): WorkerBus workers are real bundles now; ES output allows their dynamic imports, and the worker- prefix keeps them out of the PWA precache below.
  worker: {
    format: 'es',
    rollupOptions: {
      output: {
        entryFileNames: 'assets/worker-[name]-[hash].js',
        chunkFileNames: 'assets/worker-chunk-[name]-[hash].js',
      },
    },
  },

  build: {
    target: 'es2022',
    minify: 'esbuild',
    sourcemap: false,
    cssCodeSplit: true,
    chunkSizeWarningLimit: 600,
    reportCompressedSize: true,
    modulePreload: {
      polyfill: false,
      resolveDependencies: filterModulePreloadDependencies,
    },
    rollupOptions: {
      // QNBS-v3: externalizing @tauri-apps/* must NOT apply to the Tauri desktop build itself —
      // services/localServerHttp.ts's dynamic `await import('@tauri-apps/plugin-http')` would be
      // left as an unresolvable bare specifier in the packaged .deb/.msi, silently breaking local
      // Ollama/LM Studio/vLLM discovery (see docs/adr/0012-local-server-connectivity-tauri-http.md).
      // Web/Vercel builds still externalize them — those code paths are gated by isTauriRuntime()
      // and never exercised there.
      external: isTauri ? [] : [/^@tauri-apps\//],
      output: {
        // Asset hashing for cache busting
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',

        // Code splitting for better load times
        manualChunks: (id) =>
          chunkFor(id, WORKSPACE_CHUNK_RULES) ??
          resolveFirstPartyFeatureChunk(id) ??
          (id.includes('node_modules') ? chunkFor(id, VENDOR_CHUNK_RULES) : undefined),
      },
    },
    // QNBS-v3: Rolldown code splitting optimization for Vite 8
    rolldownOptions: {
      output: {
        codeSplitting: {
          // QNBS-v3 (#1330): Rolldown 1.3 inlines zod into the entry; its JIT probe must stay in assets/zod-*.js, the only CSP exemption smoke:prod grants.
          groups: [{ name: 'zod', test: /[\\/]node_modules[\\/]zod[\\/]/ }],
        },
      },
    },
  },
});

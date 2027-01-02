# Security Threat Model

**Version:** 1.0.0  
**Date:** 2026-06-05 (baseline); desktop-crypto mitigation row updated 2026-08-13 (F-05/F-06 reopened — not resolved by the 2026-07-29 change, see Mitigation Mapping below)  
**Status:** v1.24.2 baseline

This document provides a formal STRIDE threat analysis for WorldScript Studio, mapping threats to mitigations and code locations.

## STRIDE Analysis

### S - Spoofing (Identity Forgery)

| Threat                                    | Mitigation                                           | Code Location                                            |
| ----------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------- |
| User impersonation in collaboration       | Password-derived room key; awareness state encrypted | `services/collaborationService.ts:deriveEncryptionKey()` |
| AI provider spoofing via malicious config | Provider allowlist; URL validation                   | `services/ai/aiPolicy.ts:LOCAL_INFERENCE_PROVIDERS`      |
| Plugin identity spoofing                  | Zod schema validation on descriptor                  | `services/pluginRegistry.ts:PluginDescriptorSchema`      |

### T - Tampering (Data Modification)

| Threat                                                                         | Mitigation                                                                                                                                                                                                           | Code Location                                                     |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Browser IndexedDB manuscript-data modification                                 | AES-256-GCM authentication tag verification when optional at-rest encryption is configured                                                                                                                           | `services/storage/storageEncryptionService.ts:decrypt()`          |
| Desktop filesystem manuscript-data modification by a local file-write attacker | Not mitigated on current `main`: Tauri filesystem records are plaintext/compressed and require filesystem write access to alter; schema validation detects only some malformed settings, not authenticated tampering | `services/fs/*Store.ts`, `services/fs/fsCore.ts`                  |
| Collaboration payload tampering                                                | RTCDataChannel E2E encryption                                                                                                                                                                                        | `packages/collab-transport/src/crypto.js`                         |
| Settings corruption                                                            | Schema validation on load                                                                                                                                                                                            | `features/settings/settingsSlice.ts:normalizePersistedSettings()` |
| Plugin code injection                                                          | Content guard script                                                                                                                                                                                                 | `scripts/content-guard.mjs`                                       |
| AI-proposed manuscript corruption                                              | Control-character / lone-surrogate rejection with per-item skip                                                                                                                                                      | `services/proForge/applyReviewEdits.ts:validateProposedText()`    |

### R - Repudiation (Non-repudiation)

| Threat                          | Mitigation                              | Code Location                       |
| ------------------------------- | --------------------------------------- | ----------------------------------- |
| User actions not traceable      | StructuredLogger with GDPR sanitization | `services/logger.ts:createLogger()` |
| AI calls not logged             | Telemetry service (opt-in)              | `services/ai/telemetryService.ts`   |
| Collaboration actions anonymous | Awareness state includes user identity  | `services/collaborationService.ts`  |

### I - Information Disclosure

| Threat                                                                                                        | Mitigation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Code Location                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API key leakage via logs                                                                                      | StructuredLogger sanitization; never log keys                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `services/logger.ts:sanitizeLogContext()`                                                                                                                                                                       |
| Desktop API key exposure via local filesystem read                                                            | **Resolved 2026-08-14 (was "not resolved" through 2026-08-13 — see history).** Filesystem API-key persistence is disabled: `storageService`'s key methods route directly to the IndexedDB key store (random non-extractable AES-GCM key) on every platform, desktop included — the filesystem adapter's own `saveApiKey` is a defense-in-depth backstop that throws if ever called directly. The prior PBKDF2-from-reconstructible-material derivation (`deriveFileSystemCryptoKey()`) is no longer used for API keys; it remains in `fsCore.ts` as shared crypto plumbing for other filesystem-encrypted data (see [PR #356](https://github.com/qnbs/WorldScript-Studio/pull/356), closed 2026-08-18 as superseded). Legacy filesystem key files are removed on a best-effort basis (each failure is logged, not retried indefinitely) and re-entry is required if cleanup or decryption fails. **Gemini split-persistence bug also resolved:** `components/ApiKeySection.tsx` and `services/geminiService.ts` now both route through `storageService`, closing [#358](https://github.com/qnbs/WorldScript-Studio/issues/358) (previously ApiKeySection read/wrote the Gemini key via `dbService` directly while geminiService read it via `storageService`, so a key saved on desktop was invisible to the code that used it). | `services/storage/idbKeyStore.ts`, `services/storageService.ts`, `services/fs/settingsFsStore.ts`                                                                                                               |
| Desktop project/settings/snapshot/Codex/RAG/image/binder-asset data disclosure via local file-read access     | **Not resolved on current `main`.** Tauri filesystem records, including binder `.bin` payloads, are plaintext (some text records are compressed only), so an attacker who can read the app-data directory can disclose them. The separate tampering threat requires local file-write access and is modeled under Tampering above. Enabling the current browser/IndexedDB setting does not protect these files. R-15 (`docs/native/CORE-MIGRATION-LEDGER.md` row 10) is the design-complete remediation — implementation readiness is tracked live by row 10's own readiness marker, additionally gated behind row 9 (the project state-shape compatibility adapter) converging first; check the ledger directly rather than trusting a copied status here, and do not broaden this claim until implementation actually starts.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `services/fs/*Store.ts`                                                                                                                                                                                         |
| Manuscript data in IndexedDB                                                                                  | AES-256-GCM at-rest encryption                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `services/storage/storageEncryptionService.ts`                                                                                                                                                                  |
| Voice audio to cloud                                                                                          | Web Speech API consent gate                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `components/voice/VoicePrivacyConsentModal.tsx`                                                                                                                                                                 |
| DuckDB analytics unencrypted (SEC-6)                                                                          | **Bounded by design, with one prose column now encrypted:** most persisted fields are local metadata only (titles, loglines, character names, word counts, embeddings) and **nothing leaves the device**. The one column that genuinely holds literal manuscript prose, `codex_mentions.excerpt`, is now cell-level encrypted (AES-256-GCM via `services/duckdb/duckdbEncryption.ts`, reusing the IDB at-rest encryption key) whenever `enableIdbAtRestEncryption` is active: `duckdbCodexWrite()` writes ciphertext into `excerpt_enc BLOB` and nulls the plaintext `excerpt` column; `services/duckdb/codexExcerptEncryptionMigration.ts` backfills any pre-existing plaintext rows once encryption is unlocked. Gated by `enableDuckDbAnalytics` **and** the Settings → Privacy "Analytics" opt-out (`isAnalyticsPersistenceAllowed` in `app/listenerMiddleware.ts`); turning the toggle off stops all DuckDB writes + inference telemetry. Full OPFS file-level encryption remains **infeasible** — DuckDB-WASM owns the OPFS file handle directly, so there is no app-level interception point; the other metadata columns stay intentionally plaintext (bounded-exposure design).                                                                                                                                          | `app/listenerMiddleware.ts:isAnalyticsPersistenceAllowed`, `services/duckdb/duckdbAnalytics.ts:duckdbCodexWrite()`, `services/duckdb/duckdbEncryption.ts`, `services/duckdb/codexExcerptEncryptionMigration.ts` |
| Prompt injection exposing context                                                                             | Prompt sanitization                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `services/ai/ragPromptAssembly.ts:sanitizePromptBlock()`                                                                                                                                                        |
| Prompt injection via AI-proposed edits                                                                        | Control-character / lone-surrogate validation; per-item skip                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `services/proForge/applyReviewEdits.ts:validateProposedText()`                                                                                                                                                  |
| Claude BYOK key transits WorldScript's own infrastructure (web/PWA only — see §Claude serverless proxy below) | Stateless relay, no logging of key/prompt/response on any path; same-origin check rejects third-party callers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `api/_shared/claudeProxyCore.ts:handleClaudeProxyRequest()`                                                                                                                                                     |

### D - Denial of Service

| Threat                                                                                       | Mitigation                                                                                                                                                                                                                                                                                                                                                                             | Code Location                                                                            |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Large model download OOM                                                                     | Bundle exclusion from SW precache                                                                                                                                                                                                                                                                                                                                                      | `vite.config.ts:globIgnores`                                                             |
| Worker pool exhaustion                                                                       | PriorityTaskQueue with MAX_QUEUE_SIZE=32                                                                                                                                                                                                                                                                                                                                               | `packages/worker-bus/src/taskQueue.ts`                                                   |
| Infinite AI retry loops                                                                      | Exponential backoff with cap (30s)                                                                                                                                                                                                                                                                                                                                                     | `services/ai/aiRetry.ts`                                                                 |
| Malicious plugin CPU burn                                                                    | Worker isolation with timeout                                                                                                                                                                                                                                                                                                                                                          | `workers/plugin.worker.ts` (P0-2)                                                        |
| Public `claude-proxy` endpoint used as an open relay / resource-exhaustion surface (CWE-400) | Zod schema validation, 256 KiB UTF-8 body-size cap (checked via header **and** actual UTF-8 byte length), same-origin check, platform-pinned per-client in-memory rate limit (20 req/60s; `X-Forwarded-For` on Vercel, `CF-Connecting-IP` only on Cloudflare Pages), `X-Content-Type-Options: nosniff` + `Cache-Control: no-store` on all responses, 20s outbound timeout to Anthropic | `api/_shared/claudeProxyCore.ts`, `api/claude-proxy.ts`, `functions/api/claude-proxy.ts` |

### E - Elevation of Privilege

| Threat                             | Mitigation                                               | Code Location                                             |
| ---------------------------------- | -------------------------------------------------------- | --------------------------------------------------------- |
| Plugin accessing unauthorized APIs | Permission gate in sandboxed API                         | `services/pluginRegistry.ts:PERMISSION_API_MAP`           |
| Plugin cross-storage access        | Namespace prefix + length/character/traversal validation | `services/pluginRegistry.ts:validatePluginStorageKey()`   |
| Plugin storage DoS                 | Serialized value size cap (2 MiB)                        | `services/pluginRegistry.ts:validatePluginStorageValue()` |
| Collaboration without password     | CollabEncryptionRequiredError                            | `services/collaborationService.ts:connect()`              |
| Feature flag bypass                | Runtime gate checks                                      | `features/featureFlags/featureFlagsSlice.ts`              |

## Attack Trees

### AI Prompt Injection Attack Tree

```
Goal: Inject malicious prompt to extract/manipulate manuscript data
├─ OR: Direct user input in AI prompt
│  └─ Mitigation: sanitizePromptBlock() strips control chars, fences
├─ OR: RAG context poisoning
│  ├─ Vector embedding manipulation
│  │  └─ Mitigation: RAG source validation, embedding integrity
│  └─ Lexical index poisoning
│     └─ Mitigation: Index sanitization on write
├─ OR: Plugin-generated prompts
│  └─ Mitigation: Plugin sandboxed API, no direct prompt access
└─ OR: AI-proposed edits carrying malicious control characters
   └─ Mitigation: validateProposedText() rejects C0 controls, null bytes, lone surrogates
```

### Plugin Sandbox Escape Attack Tree

```
Goal: Access app state outside plugin permissions
├─ OR: Dynamic import in main thread
│  └─ Mitigation: Worker isolation (P0-2)
├─ OR: Prototype pollution
│  └─ Mitigation: Zod validation, frozen globals
├─ OR: Resource exhaustion
│  └─ Mitigation: Worker timeout, circuit breaker
├─ OR: Cross-plugin storage access
│  └─ Mitigation: `plugin:${id}:` prefix + length/char/traversal validation
├─ OR: Plugin storage DoS
│  └─ Mitigation: 2 MiB serialized value size cap
└─ OR: Crypto key extraction
   └─ Mitigation: Non-extractable CryptoKey, no key export
```

### Collaboration MITM Attack Tree

```
Goal: Intercept/decrypt collaboration traffic
├─ OR: Signaling server compromise
│  ├─ Password strength weakness
│  │  └─ Mitigation: PBKDF2 600k iterations
│  └─ Room name enumeration
│     └─ Mitigation: Deterministic salt from projectId
├─ OR: RTCDataChannel interception
│  └─ Mitigation: AES-256-GCM E2E encryption
└─ OR: Awareness state tampering
   └─ Mitigation: Encrypted awareness payload
```

### Desktop (Tauri) Local File-Read Attack Tree

```
Goal: Recover a user's cloud-provider API key from the Tauri desktop install
├─ OR: Read the Tauri AppData filesystem directly (local process / malware with user-level FS access)
│  └─ Mitigation: RESOLVED 2026-08-14. API keys are not stored there — `storageService` routes every
│     key operation to the WebView's IndexedDB key store regardless of platform; the filesystem
│     adapter's own key-write path is a defense-in-depth backstop that throws rather than
│     persisting. Legacy derived-key files are removed best-effort (logged, not guaranteed) during
│     startup cleanup. (Previously not resolved: the pre-2026-08-14 PBKDF2 derivation input was
│     public/reconstructible — see the Information Disclosure table above for that history.)
├─ OR: Read the IDB-at-rest passphrase sentinel (enableIdbAtRestEncryption)
│  └─ Mitigation: same PBKDF2 + non-extractable-key pattern; session-scoped in-memory key, never
│     persisted to disk (`services/storage/storageEncryptionService.ts`)
└─ OR: Tamper with the CSP to re-enable a weaker script-src and inject a key-exfiltration script
   └─ Mitigation: strict Tauri connect-src allowlist (no `https:` blanket); CSP is bundled into the
      signed app binary, not user-editable at runtime without re-signing (ADR-0004, ADR-0013)
```

## Mitigation Mapping

| Component                                                                           | Threat                                 | Mitigation                                                                                                                                                                                                                                                                                          | Status                                                                                                                                                                    |
| ----------------------------------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storageEncryptionService.ts`                                                       | I                                      | AES-256-GCM, PBKDF2 600k, extractable:false                                                                                                                                                                                                                                                         | ✅ Complete                                                                                                                                                               |
| `collaborationService.ts`                                                           | S,T,I                                  | Password-derived key, E2E encryption                                                                                                                                                                                                                                                                | ✅ Complete                                                                                                                                                               |
| `pluginRegistry.ts`                                                                 | E,D                                    | Permission gate, sandboxed API                                                                                                                                                                                                                                                                      | ✅ Complete (P0-2: worker isolation via plugin.worker.ts)                                                                                                                 |
| `aiPolicy.ts`                                                                       | S                                      | Provider allowlist, localStorageOnly gate                                                                                                                                                                                                                                                           | ✅ Complete                                                                                                                                                               |
| `logger.ts`                                                                         | I,R                                    | GDPR sanitization, no key logging                                                                                                                                                                                                                                                                   | ✅ Complete                                                                                                                                                               |
| `sw.js`                                                                             | I                                      | Network-only for AI hosts                                                                                                                                                                                                                                                                           | ✅ Complete                                                                                                                                                               |
| `tauri.conf.json`                                                                   | I                                      | Strict CSP — explicit `connect-src` allowlist, no `https:` blanket                                                                                                                                                                                                                                  | ✅ Complete                                                                                                                                                               |
| `index.html` (web PWA)                                                              | I                                      | CSP `connect-src` uses the explicit shared origin list; no `https:`/`http:`/`ws:` wildcards; runtime preflight rejects unlisted configured endpoints                                                                                                                                                | ✅ Complete ([ADR-0004](adr/0004-csp-connect-src-byok-tradeoff.md))                                                                                                       |
| `vercel.json` / `public/_headers` / `nginx.conf`                                    | I                                      | `Content-Security-Policy` response header, mirrors the meta CSP (`frame-ancestors 'none'` only takes effect as a header)                                                                                                                                                                            | ✅ Complete on Vercel/CF/Docker. **GitHub Pages cannot set response headers at all** — the `index.html` meta CSP is the sole enforcement there.                           |
| `script-src` (all 5 CSP surfaces)                                                   | D (denial of advertised functionality) | `'wasm-unsafe-eval'` (not `'unsafe-eval'`) — WebAssembly compile/instantiate for WebLLM/ONNX/Transformers.js/DuckDB-WASM/Whisper/Kokoro; plugin-sandbox WASM denial (`workers/plugin.worker.ts`) is a separate JS-level guard, unaffected                                                           | ✅ Complete ([ADR-0013](adr/0013-csp-wasm-and-blob-frames.md)) — was absent 2026-05-27 to 2026-07-29, blocking the entire local-inference stack in production (F-01/F-02) |
| `api/_shared/claudeProxyCore.ts` (Vercel Edge Function + Cloudflare Pages Function) | I, D                                   | Schema validation, UTF-8 body-size cap, same-origin check, platform-pinned per-client rate limit (`X-Forwarded-For` on Vercel, `CF-Connecting-IP` only on Cloudflare Pages), `nosniff` + `no-store` on local and relayed responses, outbound timeout, no logging of key/prompt/response on any path | ✅ Complete ([ADR-0016](adr/0016-native-grok-and-claude-providers.md) Track B)                                                                                            |

### CSP connect-src: shared allowlist and endpoint preflight (ADR-0004)

The web PWA and Tauri surfaces now use the same explicit origin list from
`config/csp-connect-src.json`, generated into every deployment surface by `scripts/sync-csp.mjs`.
The shipped `openAiCompatibleBaseUrl` feature therefore supports only explicitly admitted origins;
an arbitrary custom proxy is rejected before fetch with a clear policy error rather than appearing as
an opaque network failure. `http:`/`ws:` scheme-wildcards remain disallowed (cleartext exfiltration
blocked). Tauri's native HTTP plugin is a separate transport and may be used for admitted local
desktop endpoints; browser-local requests are checked by the same runtime preflight. Regression
coverage includes the shared policy, all seven emitted CSP strings, and endpoint rejection in
`tests/unit/csp.test.ts`, `tests/unit/cspCorrectness.test.ts`, and `tests/unit/cspOriginPolicy.test.ts`.

**Host header CSP (2026-07-28):** `vercel.json`, `public/_headers`, and `nginx.conf` now set a real
`Content-Security-Policy` response header, identical to the meta CSP above — `connect-src` is
unchanged (this tradeoff still applies there), but `frame-ancestors 'none'` only takes effect as a
header, never as a meta tag, so that's a genuine additional control on Vercel/Cloudflare Pages/Docker.
**GitHub Pages — the canonical upstream mirror — cannot set any HTTP response header**, so the meta
CSP above remains its _only_ enforcement point, and `Permissions-Policy` cannot be set there under any
circumstance (no meta-tag equivalent exists for it). Regression test:
`tests/unit/deploymentHeaders.test.ts`.

### CSP script-src: `'wasm-unsafe-eval'` (ADR-0013)

From 2026-05-27 (`faad8f0`) to 2026-07-29, `script-src` was `'self'` with no `'wasm-unsafe-eval'`
on any of the 5 deployment surfaces, so `WebAssembly.instantiate` was blocked in every Chromium
browser in production — the entire advertised local-inference stack (WebLLM, ONNX Runtime Web,
Transformers.js, DuckDB-WASM, Whisper-STT, Kokoro-TTS) never functioned. No test caught this: the
existing CSP tests (Layer A) only assert cross-surface _consistency_, and `scripts/smoke-prod-build.mjs`
listened only for `pageerror`, which CSP violations never fire (they surface as `console` warnings and
`securitypolicyviolation` DOM events instead). This is now closed with `'wasm-unsafe-eval'` (never
the broader `'unsafe-eval'`) plus two new test layers: **Layer B** (`tests/unit/cspCorrectness.test.ts`
— functional-directive assertions across all 5 surfaces, including a check that would have caught the
inline-script defect on day one) and **Layer C** (the hardened `smoke-prod-build.mjs`, which now
captures both violation channels and runs a real `WebAssembly.instantiate` probe in headless
Chromium). **Does this weaken the plugin sandbox?** No — `workers/plugin.worker.ts` sets
`self.WebAssembly = undefined` before executing untrusted plugin code and restores it on both the
success and error paths, independent of CSP; the adversarial tests in
`tests/unit/workers/plugin.worker.test.ts` remain green, unaffected. Full decision record:
[`docs/adr/0013-csp-wasm-and-blob-frames.md`](adr/0013-csp-wasm-and-blob-frames.md).

### Claude serverless proxy trust-model change (ADR-0016 Track B)

Every cloud AI provider in WorldScript except Claude-on-web is a **direct browser→provider** call —
the user's API key leaves their machine and goes straight to Gemini/OpenAI/Grok/OpenRouter, never
touching WorldScript's own infrastructure. **This is the one exception.** Anthropic blocks direct
browser requests entirely (no CORS allowlist WorldScript can request), so the web/PWA build (Vercel,
Cloudflare Pages — not GitHub Pages, which is static-only and can host neither function) relays
Claude calls through `api/claude-proxy.ts` / `functions/api/claude-proxy.ts`, both thin
platform-specific wrappers around the shared `api/_shared/claudeProxyCore.ts` relay. Concretely: the
user's browser → WorldScript's own Vercel/Cloudflare deployment → `api.anthropic.com`. The desktop
app (Tauri, ADR-0012's native-HTTP escape hatch — see [ADR-0016 Track A](adr/0016-native-grok-and-claude-providers.md))
does **not** go through this proxy; it calls Anthropic directly, matching every other provider's
trust model.

**Statelessness guarantee:** the proxy is a pure relay. It never writes the API key, prompt, or
response to any log, database, or cache — `tests/unit/api/claudeProxyCore.test.ts` asserts
`console.log`/`.warn`/`.error` are never called on any code path (success, validation failure, rate
limit, upstream error). **Abuse controls** (the endpoint is public and unauthenticated by
necessity — it exists so _any_ user's own browser can reach it): Zod schema validation, a 256 KiB
body-size cap enforced against both the declared `Content-Length` header and incremental stream
reading of received UTF-8 bytes (defeats a spoofed header and multi-byte expansion without buffering
unbounded payloads), a same-origin check (`Origin` header's exact scheme + host + port `URL.origin`
must match the deployment's own `URL.origin` — rejects cross-origin and scheme-mismatched browser
pages), a best-effort per-client-IP rate limit (20 requests/60s, in-memory with bounded per-client
history — genuinely per-instance, not distributed; see the code comment for why a platform
KV/rate-limit product was judged out of scope), `Cache-Control: no-store` and
`X-Content-Type-Options: nosniff` on both local error responses and passed-through upstream
responses, and a 20s timeout on the outbound call to Anthropic so a hung upstream can't tie up
function instances indefinitely.

**Per-edge client IP boundary and residual limits:** client IP extraction is pinned per hosting
edge rather than trusting a generic header chain across platforms:

- **Vercel Edge (`api/claude-proxy.ts`):** reads the first hop of `X-Forwarded-For`. Per
  [Vercel's Request Headers documentation](https://vercel.com/docs/headers/request-headers#x-forwarded-for),
  Vercel overwrites incoming `X-Forwarded-For` values by default to prevent IP spoofing (forwarding
  a custom proxy's header requires an explicit Enterprise Trusted Proxy configuration, which
  WorldScript does not enable).
- **Cloudflare Pages (`functions/api/claude-proxy.ts`):** reads
  [`CF-Connecting-IP`](https://developers.cloudflare.com/fundamentals/reference/http-headers/#cf-connecting-ip)
  exclusively and falls back to `'unknown'` when that header is missing or blank — it never falls
  back to `X-Forwarded-For`, preventing spoofed `X-Forwarded-For` values from bypassing per-IP
  throttling at the Pages edge.
- **Residual boundaries:** (1) the `Origin` check is a browser-enforced cross-origin barrier, not
  cryptographic client authentication — a non-browser script can supply any `Origin` header, so
  non-browser abuse is bounded in repository code only by schema/model allowlisting, streaming
  body-size and token ceilings, timeout, and the single-instance in-memory limiter (any distributed
  hosting-provider WAF or edge rate-limit rule is configured separately outside repository code,
  tracked under #1364); (2) the in-memory limiter is per-isolate, not globally distributed across
  edge PoPs; (3) requests arriving without the platform's edge IP header share the `'unknown'`
  bucket (fail-closed throttling rather than bypassing the limiter). This edge-hardening slice is
  separate from the broader provider exposure qualification tracked in #1418.

**What this does _not_ change:** the proxy never sees the user's manuscript content in a way it
didn't already see as the request body — it is a transit point, not a new data store. It also
doesn't affect the CSP tradeoff above (ADR-0004): the client→proxy leg is same-origin (`'self'`,
already allowed), and the proxy→Anthropic leg is server-side, never subject to browser CSP at all.

**Monitoring / anomaly detection:** the proxy intentionally does **not** perform in-app logging of
requests, rate-limit hits, or errors — `tests/unit/api/claudeProxyCore.test.ts` enforces a hard
zero-console-call guarantee on every path, and adding request-level logging here would violate that
stateless contract. Instead, rely on the hosting platform's own request-level observability:
**Vercel Function Logs** or **Vercel Observability** (primary deployment) for request volume, status
codes, and latency; on Cloudflare Pages, **Cloudflare Workers Metrics/Analytics** and **Workers
Logs** provide the equivalent view — note that Workers observability (Logs) is opt-in and must be
explicitly enabled in the Worker's Wrangler configuration (`observability.enabled = true`) before
it captures anything. Spikes in 429 (rate-limited) or 4xx responses on the `claude-proxy`
route are the actionable signal for abuse; alert thresholds should be configured directly in the
platform dashboard, not in application code.

## Security Checklist

- [x] PBKDF2 iterations ≥ 600,000 (OWASP 2024 minimum)
- [x] CryptoKey extractable = false everywhere
- [x] IV uniqueness per operation (random 12-byte)
- [x] No API keys in localStorage/sessionStorage
- [x] No console.log of sensitive data
- [x] CSP connect-src: shared explicit origins on all surfaces; runtime preflight rejects unlisted endpoints (ADR-0004)
- [x] Collaboration requires password in production
- [x] Plugin system permission-gated
- [x] Plugin system Worker-isolated (P0-2) — `workers/plugin.worker.ts`
- [x] DuckDB analytics privacy-gated (SEC-6) — writes require `enableDuckDbAnalytics` **and** the Settings → Privacy "Analytics" opt-out (`isAnalyticsPersistenceAllowed`, `app/listenerMiddleware.ts`); only local metadata is stored, nothing leaves the device.
- [x] DuckDB cell-level excerpt encryption (SEC-6, v1.25.0) — `codex_mentions.excerpt` (the one column holding literal manuscript prose) is AES-256-GCM encrypted into `excerpt_enc BLOB` and nulled from the plaintext column when `enableIdbAtRestEncryption` is active, with a backfill migration for pre-existing rows (`services/duckdb/codexExcerptEncryptionMigration.ts`).
- [ ] DuckDB OPFS file-level encryption (SEC-6) — **infeasible / accepted risk, not deferred-pending-work.** DuckDB-WASM owns the OPFS file handle directly (`workers/v2/duckdb.worker.ts`), leaving no app-level interception point for transparent file encryption. Remaining plaintext metadata columns (`title`/`logline`/`name`/`character_names`/`label`) are bounded-exposure by design, not manuscript prose.
- [x] Voice WASM download UX (P0-5) — `components/voice/VoiceModelDownloadModal.tsx`
- [x] Claude web proxy (ADR-0016 Track B): stateless (no key/prompt/response logging), schema-validated, UTF-8 body-size-capped, same-origin-checked, platform-pinned rate-limited (`X-Forwarded-For` on Vercel, `CF-Connecting-IP` only on Cloudflare Pages), `nosniff` + `no-store` on all responses, timeout-bounded — `api/_shared/claudeProxyCore.ts`

## References

- OWASP 2024 Password Storage Guidelines
- NIST SP 800-63B Digital Identity Guidelines
- CWE-200: Exposure of Sensitive Information
- CWE-79: Cross-site Scripting (XSS)
- CWE-89: SQL Injection (N/A - no SQL backend)

---

name: worldscript-ai-providers
description: "Change, audit or qualify WorldScript Studio's AI provider and model integrations, cloud (OpenRouter, Anthropic, OpenAI, Gemini, Grok) and local (Ollama, browser and WebGPU engines, LoRA), including model catalogues, discovery, settings migration, consent, streaming, cancellation, fallback and cost control. Use when touching services/ai, services/aiProviderService.ts, provider settings UI, the Claude proxy, CSP connect-src, or provider evidence for GH #1293. Not for prompt wording or non-AI settings."
license: MIT
---

# AI providers and models

This skill covers the AI audit programme (GH #1293: W0 inventory, ADR and threat model in #1294, then lanes C–H).

Read these before changing behaviour:

- `docs/adr/0002-local-ai-stack-layering.md`
- `docs/adr/0016-native-grok-and-claude-providers.md`
- `docs/AI-MODEL-PROVIDER-QUALIFICATION.md`
- `docs/SECURITY-THREAT-MODEL.md`
- the nested guides that the root `CLAUDE.md` maps: `services/CLAUDE.md`, `features/lora/CLAUDE.md`, `services/copilot/CLAUDE.md`, `services/proForge/CLAUDE.md`

## Map of the trust boundaries

| Boundary           | Where                                                                                    | Rule                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------ | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloud consent      | `services/ai/aiPolicy.ts`: `assertCloudAiAllowed` and `assertCloudAiAllowedSync`         | Every cloud call path asserts it. The gate reads only the active AI mode (`services/ai/aiModeService.ts`): `local` and `eco` block cloud providers, and the default `hybrid` allows them. A thunk that forgets the assertion is therefore **not** blocked by default; prove the assertion with a test. The legacy `privacy.localStorageOnly` flag is only migrated into `aiMode`. |
| LoRA locality      | `assertLoraLocalOnly`                                                                    | Adapters never reach a cloud provider                                                                                                                                                                                                                                                                                                                                             |
| Admitted model IDs | `services/ai/cloudModelCatalog.ts`, split into admitted, preview and legacy per provider | A catalogue change is a reviewed code change with a dated source                                                                                                                                                                                                                                                                                                                  |
| Server proxy       | `api/_shared/claudeProxyCore.ts` `ALLOWED_MODELS` mirrors the catalogue                  | Never widen it from remote or discovered data                                                                                                                                                                                                                                                                                                                                     |
| Network egress     | `config/csp-connect-src.json`, guarded by `tests/unit/csp*.test.ts`                      | Adding a host is a security change: test it, and record the reason in the PR body                                                                                                                                                                                                                                                                                                 |
| Request contract   | `services/ai/contracts/providerRequest.ts`                                               | Validate provider responses with schemas before use                                                                                                                                                                                                                                                                                                                               |

## Rules that keep failing review

- **Discovered models** (OpenRouter catalogue, `services/ai/discovery/*`) are candidates. Never promote them to defaults, never auto-select an expensive model, and never rewrite a stored unknown or custom model ID. Show it as unavailable or unsupported and keep it.
- **Settings migrations** preserve the stored value, keep it distinct from the applied value, and handle unknown, malformed and removed enum values without changing behaviour silently.
- **Streaming:** every request carries an `AbortSignal` from the UI through to `fetch`. Cancelling must stop token accounting and leave no partial write in the manuscript.
- **Fallback** (`services/ai/hybridFallback.ts`, the heuristic fallbacks in `docs/adr/0011-ai-heuristic-fallbacks.md`) must be visible to the user. Never present fallback output as model output.
- **Cost:** no paid or credentialed inference in tests, CI or qualification. Use recorded fixtures and mocked `fetch`. Probe a live endpoint only when it is free, unauthenticated and the owner has approved it.
- **Official provider documentation first.** Check model IDs, parameters and deprecations against the provider's current docs at implementation time, and record the URL and checked date in the PR or issue.

## Qualification

1. Unit tests for the policy assertion, the catalogue state (admitted, preview, legacy, unknown) and the migration (stored vs applied view), plus schema rejection of malformed responses. Thunk tests mock `services/ai/aiPolicy` (`tests/CLAUDE.md`).
2. A no-network, no-cost regression: with consent off, no `fetch` reaches a cloud origin.
3. Hosted E2E for user-visible provider state, with a mocked catalogue, for example the OpenRouter picker in `tests/e2e/model-picker-focus.spec.ts`.
4. Evidence vocabulary: `SOURCE_CONFIRMED` vs `FIXTURE_VERIFIED` vs `HOSTED_RUNTIME_VERIFIED`. A credentialed path that was not run stays `CREDENTIAL_REQUIRED`, with the gap listed.

## Stop and escalate

- Kokoro and voice model downloads, R-15 and Gate 4 are paused by the owner.
- New paid services, API billing, provider keys in CI, or any change to who can reach the proxy.
- A request to integrate a new SDK, for example TypeSafe. It stays a deferred evaluation item without a concrete, qualified use case.

# Agent Skills

Repository skills give coding agents WorldScript-specific workflows: when to apply them, what to verify, and when to stop. They follow the open [Agent Skills specification](https://agentskills.io/specification).

Skills **complement** the authoritative instructions; they never replace them:

- `AGENTS.md`, `CLAUDE.md` and the nested guides
- hooks and CI gates
- owner holds

If a skill and those sources disagree, the sources win and the skill is fixed.

## Layout

| Path                                 | Role                                                                                   |
| ------------------------------------ | -------------------------------------------------------------------------------------- |
| `.agents/skills/<name>/SKILL.md`     | **Canonical source.** Edit skills here only.                                           |
| `.claude/skills/<name>`              | Claude Code adapter: a relative symlink to `../../.agents/skills/<name>`, never a copy |
| `scripts/check-agent-skills.mjs`     | Validator and Windows repair, guarded by `tests/unit/checkAgentSkills.test.ts`         |
| `.github/workflows/agent-skills.yml` | Qualifies the layout on Linux and on a Windows checkout without symlinks               |

`.claude/` is otherwise ignored. Only `.claude/skills/` is tracked, so personal `settings.local.json` files stay local.

## Discovery by agent

| Agent                            | Reads                                                                                                                                    | Evidence                                                                                                                                |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code (2.1.347, Linux)     | `.claude/skills/<name>`, including a symlink to a folder elsewhere ([docs](https://code.claude.com/docs/en/skills))                      | Verified 2026-12-15 with a probe repository. A symlinked skill was listed; a skill only under `.agents/skills/` was not.                |
| Claude Code in a linked worktree | The worktree's own `.claude/skills` (tracked, so every worktree has it). Without one, v2.1.277+ falls back to the main checkout's skills | Documented behaviour. This repository's bare-root layout has no main checkout, so the tracked adapters are what make worktrees work.    |
| OpenAI Codex                     | `.agents/skills` from the working directory up to the repository root, plus `$HOME/.agents/skills`; follows symlinks                     | Documented; not yet probed here                                                                                                         |
| Claude Code on Windows           | See below                                                                                                                                | The CI job verifies the junction serves the canonical files. Discovery by Claude Code itself on Windows is still `REAL_DEVICE_PENDING`. |
| Cursor and others                | Their own rule systems (`.cursor/rules`)                                                                                                 | Not claimed. Add a row only after a probe.                                                                                              |

A canonical skill without a Claude adapter is allowed. It stays visible to Codex but not to Claude Code. The vendored `typesafe-ai` skill (below) is kept that way on purpose.

## Windows

Git writes a committed symlink as a small text file when `core.symlinks` is false. That is the outcome of the clone-time probe on most Windows machines without Developer Mode. Claude Code then sees a file, not a skill folder. Two supported fixes:

1. **Preferred:** enable Windows Developer Mode, then clone with `git clone -c core.symlinks=true …`. The links check out as real symlinks.
2. **Fallback:** run `node scripts/check-agent-skills.mjs --repair` from the repository root after checkout. It does three things:
   - replaces each placeholder with a **directory junction** to the canonical folder (junctions need no elevation)
   - marks the entry `skip-worktree` so `git status` stays clean
   - re-validates the layout

   To undo for one entry: `git update-index --no-skip-worktree -- .claude/skills/<name>`, then `git checkout -- .claude/skills/<name>`.

Codex reads the canonical tree directly, so it is unaffected either way.

## Adding or changing a skill

1. **Search first.** Check existing repository skills, personal skills, and official sources ([anthropics/skills](https://github.com/anthropics/skills), the `claude-plugins-official` marketplace). Adopt or adapt before writing a new skill. A skill must add operational value beyond `AGENTS.md` and `docs/`, such as decision rules, environment traps or verification recipes. Do not restate policy.
2. **Write** `.agents/skills/<name>/SKILL.md`:
   - The name is lowercase with hyphens, prefixed `worldscript-`, and equal to the folder name.
   - The description says what the skill does, when to use it, and when not to (at most 1,024 characters, no angle brackets).
   - Keep the body under about 100 lines. Move long references to `references/` one level deep.
   - Add `license: MIT` and `metadata.scope: qnbs/WorldScript-Studio`.
3. **Link it:** `ln -s ../../.agents/skills/<name> .claude/skills/<name>`.
4. **Validate:** run `node scripts/check-agent-skills.mjs` and the unit test. The official `skill-creator` plugin's `quick_validate.py` applies the same specification checks.
5. **Qualify triggering** for skills that matter, on a small bounded set. Write a few prompts that should activate the skill and a few that should not. Compare runs with and without the skill only when the cost is justified. Model-based evaluation uses the maintainer's subscription, never API billing, and stays separate from the `/eval-builder` code-review evaluation (GH #1387).
6. **Ship** through the normal signed PR flow. Group related skill changes in one PR. Do not open one PR per skill.

**No secrets or private data in skills:** no credentials, personal identifiers, local account paths, private handoffs or session URLs.

## Activation, precedence and personal configuration

- Claude Code precedence on a name collision is enterprise over personal over project. Plugin skills are namespaced (`plugin:skill`) and never collide.
- Personal skills and their activation are machine-local. Use `skillOverrides` in the start directory's `.claude/settings.local.json`:
  - `on`
  - `name-only`
  - `user-invocable-only`
  - `off`
- A project-local entry overrides the user-level entry for the same skill. This was verified on 2026-12-15.
- The `/skills` menu writes to the same local file. `/skill-doctor` reports each skill's context cost and usage.

## Maintenance

- Review a skill when its procedure changes, when it fires on unrelated tasks, when a recurring mistake shows a gap, or when `/skill-doctor` shows it is never used.
- Prefer turning a skill rule into a deterministic check (a script, test or lint rule) once it can be checked by code. Then shorten the skill.
- Retire a skill only after checking that no other skill, document or workflow references it. Remove the adapter and the canonical folder in the same change.

## Vendored third-party skill: `typesafe-ai`

- **Source:** `.agents/skills/typesafe-ai` comes from `typesafe-ai/skills` (MIT), pinned by hash in `skills-lock.json`.
- **Status:** a deferred exploratory item. It has no Claude adapter, and nothing in the application uses TypeSafe.
- **Candidate uses** to evaluate before any integration, each needing a concrete use case and qualification:
  - structured judgments over writing metadata (scene tension or pacing labels, point-of-view and tense consistency flags)
  - ranking retrieved passages for the RAG context
  - routing a request between local and cloud models
- **Blocking questions:**
  - Manuscript text must not leave the device without explicit cloud consent.
  - It needs offline behaviour.
  - It has a cost.
  - Provenance of the model output must be visible to the writer.

# Agent Skills

Repository skills give coding agents WorldScript-specific workflows: when to apply them, what to verify, and when to stop. They follow the open [Agent Skills specification](https://agentskills.io/specification).

Skills **complement** the authoritative instructions; they never replace them:

- `AGENTS.md`, `CLAUDE.md` and the nested guides
- hooks and CI gates
- owner holds

If a skill and those sources disagree, the sources win and the skill is fixed.

## Layout

| Path                                 | Role                                                                                                               |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `.agents/skills/<name>/SKILL.md`     | **Canonical source.** Edit skills here only.                                                                       |
| `.claude/skills/<name>/SKILL.md`     | Claude Code adapter, generated: the canonical frontmatter plus a pointer to the canonical file. Never edit by hand |
| `scripts/check-agent-skills.mjs`     | Validator and adapter generator (`--write`), guarded by `tests/unit/checkAgentSkills.test.ts`                      |
| `.github/workflows/agent-skills.yml` | Qualifies the layout on Linux and on a default Windows checkout                                                    |

`.claude/` is otherwise ignored. Only `.claude/skills/` is tracked, so personal `settings.local.json` files stay local.

**Why generated files, not symlinks:** the required _Reviewer Governance Trust Boundary_ check unpacks each PR's tree as untrusted input and refuses any symlink in it, on purpose. Adapters are therefore plain files. The adapter carries the canonical frontmatter, so Claude Code routes on exactly the canonical `name` and `description`; its body tells the agent to read the canonical `SKILL.md`. Body-only edits to a canonical skill need no regeneration; frontmatter edits do, and the check fails until they are regenerated.

## Discovery by agent

| Agent                            | Reads                                                                                                                                    | Evidence                                                                                                                             |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Claude Code (2.1.347, Linux)     | `.claude/skills/<name>/SKILL.md` ([docs](https://code.claude.com/docs/en/skills))                                                        | Verified 2026-12-15 with a probe repository: a skill only under `.agents/skills/` was not listed; one under `.claude/skills/` was.   |
| Claude Code in a linked worktree | The worktree's own `.claude/skills` (tracked, so every worktree has it). Without one, v2.1.277+ falls back to the main checkout's skills | Documented behaviour. This repository's bare-root layout has no main checkout, so the tracked adapters are what make worktrees work. |
| OpenAI Codex                     | `.agents/skills` from the working directory up to the repository root, plus `$HOME/.agents/skills`                                       | Documented; not yet probed here                                                                                                      |
| Claude Code on Windows           | Same plain files as on Linux                                                                                                             | The CI job validates a default Windows checkout. Discovery by Claude Code itself on Windows is still `REAL_DEVICE_PENDING`.          |
| Cursor and others                | Their own rule systems (`.cursor/rules`)                                                                                                 | Not claimed. Add a row only after a probe.                                                                                           |

A canonical skill without a Claude adapter is allowed. It stays visible to Codex but not to Claude Code. The vendored `typesafe-ai` skill (below) is kept that way on purpose.

## Windows

Nothing to set up. Adapters are ordinary files, so a default checkout works without Developer Mode, `core.symlinks` or any repair step. The checker compares line-ending-neutral content, so `core.autocrlf=true` checkouts pass too. The workflow qualifies exactly that on `windows-latest`.

## Adding or changing a skill

1. **Search first.** Check existing repository skills, personal skills, and official sources ([anthropics/skills](https://github.com/anthropics/skills), the `claude-plugins-official` marketplace). Adopt or adapt before writing a new skill. A skill must add operational value beyond `AGENTS.md` and `docs/`, such as decision rules, environment traps or verification recipes. Do not restate policy.
2. **Write** `.agents/skills/<name>/SKILL.md`:
   - The name is lowercase with hyphens, prefixed `worldscript-`, and equal to the folder name. Only a vendored skill pinned in `skills-lock.json` keeps its upstream name; the checker enforces both.
   - The description says what the skill does, when to use it, and when not to (at most 1,024 characters, no angle brackets).
   - Quote the description (`"…"`) when it contains `: `, ` #` or starts with a YAML indicator such as `-`. Unquoted, ` #` starts a YAML comment and silently cuts the description off for every agent, so the checker rejects it instead of guessing.
   - Keep the body under about 100 lines. Move long references to `references/` one level deep.
   - Add `license: MIT`. Keep the frontmatter flat: the repository's Markdown formatter flattens nested YAML blocks, and the checker rejects the stray keys that leaves behind.
3. **Generate the Claude adapter:** `node scripts/check-agent-skills.mjs --write <name>` for a new skill. After a frontmatter change, `node scripts/check-agent-skills.mjs --write` regenerates every existing adapter. It refuses, before writing anything, a name that is not a plain skill name, a requested name with no canonical skill (a typo), and any symlink on a path it would read or write, ancestors such as `.claude` included. Leave a skill without an adapter only on purpose (Codex-only, like `typesafe-ai`).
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
- Rollback of this layout: delete `.claude/skills/<name>` (Claude Code stops listing the skill) or the whole `.claude/skills/` folder. The canonical tree is unaffected.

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

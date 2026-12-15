import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  checkAgentSkills,
  inspectAdapter,
  parseFrontmatter,
  repairAdapters,
  validateSkill,
} from '../../scripts/check-agent-skills.mjs';

const repoRoot = path.resolve(__dirname, '../..');
const skill = (name: string, description = 'Use when testing the agent skills checker.') =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`;

let tmpRoots: string[] = [];
function fixture(skills: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-skills-'));
  tmpRoots.push(root);
  for (const [name, text] of Object.entries(skills)) {
    fs.mkdirSync(path.join(root, '.agents/skills', name), { recursive: true });
    fs.writeFileSync(path.join(root, '.agents/skills', name, 'SKILL.md'), text);
  }
  fs.mkdirSync(path.join(root, '.claude/skills'), { recursive: true });
  return root;
}
const link = (root: string, name: string, target = `../../.agents/skills/${name}`) =>
  fs.symlinkSync(target, path.join(root, '.claude/skills', name), 'dir');

afterEach(() => {
  for (const root of tmpRoots) fs.rmSync(root, { recursive: true, force: true });
  tmpRoots = [];
});

describe('repository agent skills', () => {
  it('keeps every tracked skill valid and every Claude adapter linked to its canonical skill', () => {
    expect(checkAgentSkills(repoRoot)).toEqual([]);
  });
});

describe('validateSkill', () => {
  it('accepts a spec-conformant skill, including a folded description', () => {
    expect(validateSkill('demo-skill', skill('demo-skill'))).toEqual([]);
    const folded =
      '---\nname: folded\ndescription: >\n  Use when the description\n  spans lines.\n---\n';
    expect(parseFrontmatter(folded)?.description).toBe('Use when the description spans lines.');
    expect(validateSkill('folded', folded)).toEqual([]);
  });

  it('rejects names, descriptions and sizes outside the Agent Skills limits', () => {
    expect(validateSkill('Bad--Name', skill('Bad--Name')).join()).toMatch(/folder name/);
    expect(validateSkill('demo', skill('other')).join()).toMatch(/must equal the folder name/);
    expect(validateSkill('demo', skill('demo', 'x'.repeat(1025))).join()).toMatch(/1-1024/);
    expect(validateSkill('demo', skill('demo', 'Edit locales/<lang>.json')).join()).toMatch(
      /angle brackets/,
    );
    const long = `${skill('demo')}${'line\n'.repeat(500)}`;
    expect(validateSkill('demo', long).join()).toMatch(/references\//);
    expect(validateSkill('demo', '# no frontmatter').join()).toMatch(/no frontmatter/);
    // A formatter that drops the indentation of a nested `metadata:` block leaves a stray key.
    const flattened =
      '---\nname: demo\ndescription: Use when testing.\nmetadata:\nscope: repo\n---\n';
    expect(validateSkill('demo', flattened).join()).toMatch(/unknown frontmatter key "scope"/);
  });
});

describe('Claude adapters', () => {
  it('flags an adapter without a canonical skill and one pointing elsewhere', () => {
    const root = fixture({ alpha: skill('alpha'), beta: skill('beta') });
    link(root, 'alpha', '../../.agents/skills/beta');
    fs.mkdirSync(path.join(root, '.claude/skills/orphan'));
    const problems = checkAgentSkills(root).join('\n');
    expect(problems).toMatch(/alpha: must be a symlink .*wrong-target/);
    expect(problems).toMatch(/orphan: no canonical/);
  });

  it('allows a canonical skill without an adapter (Codex-only, such as a deferred skill)', () => {
    const root = fixture({ alpha: skill('alpha'), deferred: skill('deferred') });
    link(root, 'alpha');
    expect(checkAgentSkills(root)).toEqual([]);
  });

  it('detects a symlink checked out as a text file and repairs it into a working link', () => {
    const root = fixture({ alpha: skill('alpha') });
    // What git writes when core.symlinks is false: a file holding the link text.
    fs.writeFileSync(path.join(root, '.claude/skills/alpha'), '../../.agents/skills/alpha');
    expect(inspectAdapter(root, 'alpha')).toBe('placeholder');
    expect(checkAgentSkills(root).join()).toMatch(/--repair/);

    const gitCalls: string[][] = [];
    const repaired = repairAdapters(root, {
      platform: 'linux',
      git: (_r, args) => gitCalls.push(args),
    });

    expect(repaired).toEqual(['alpha']);
    expect(inspectAdapter(root, 'alpha')).toBe('linked');
    expect(fs.readFileSync(path.join(root, '.claude/skills/alpha/SKILL.md'), 'utf8')).toContain(
      'name: alpha',
    );
    expect(gitCalls).toEqual([['update-index', '--skip-worktree', '--', '.claude/skills/alpha']]);
    expect(checkAgentSkills(root)).toEqual([]);
  });

  it('repairs with an absolute junction target on Windows', () => {
    const root = fixture({ alpha: skill('alpha') });
    fs.writeFileSync(path.join(root, '.claude/skills/alpha'), '../../.agents/skills/alpha\n');
    repairAdapters(root, { platform: 'win32', git: () => undefined });
    // On Linux the junction type is ignored and a symlink with the absolute target is made.
    expect(fs.readlinkSync(path.join(root, '.claude/skills/alpha'))).toBe(
      path.resolve(root, '.agents/skills/alpha'),
    );
    expect(inspectAdapter(root, 'alpha')).toBe('linked');
  });

  it('leaves correct links and unrelated files untouched', () => {
    const root = fixture({ alpha: skill('alpha') });
    link(root, 'alpha');
    expect(repairAdapters(root, { git: () => undefined })).toEqual([]);
  });
});

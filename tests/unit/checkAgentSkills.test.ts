import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  adapterFor,
  checkAgentSkills,
  parseFrontmatter,
  validateSkill,
  writeAdapters,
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
const adapterPath = (root: string, name: string) =>
  path.join(root, '.claude/skills', name, 'SKILL.md');
const readAdapter = (root: string, name: string) =>
  fs.readFileSync(adapterPath(root, name), 'utf8');

afterEach(() => {
  for (const root of tmpRoots) fs.rmSync(root, { recursive: true, force: true });
  tmpRoots = [];
});

describe('repository agent skills', () => {
  it('keeps every tracked skill valid and every Claude adapter in sync with its canonical skill', () => {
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
  it('carry the canonical frontmatter verbatim and point to the canonical skill', () => {
    const canonical = skill('alpha', 'Use when the alpha workflow applies.');
    const adapter = adapterFor('alpha', canonical);
    expect(parseFrontmatter(adapter)).toEqual(parseFrontmatter(canonical));
    expect(adapter).toContain('Read `.agents/skills/alpha/SKILL.md`');
    expect(adapter).not.toContain('# alpha');
  });

  it('are written for existing adapters plus named skills, never for every canonical skill', () => {
    const root = fixture({
      alpha: skill('alpha'),
      beta: skill('beta'),
      deferred: skill('deferred'),
    });
    expect(writeAdapters(root, ['alpha'])).toEqual(['alpha']);
    expect(writeAdapters(root, ['beta']).sort()).toEqual(['alpha', 'beta']);
    // A canonical skill without an adapter stays Codex-only (such as a deferred vendor skill).
    expect(fs.existsSync(adapterPath(root, 'deferred'))).toBe(false);
    expect(checkAgentSkills(root)).toEqual([]);
  });

  it('flags an adapter that drifted from its canonical skill until it is regenerated', () => {
    const root = fixture({ alpha: skill('alpha') });
    writeAdapters(root, ['alpha']);
    const canonical = path.join(root, '.agents/skills/alpha/SKILL.md');
    fs.writeFileSync(canonical, skill('alpha', 'Use when the new description applies.'));
    expect(checkAgentSkills(root).join()).toMatch(/alpha\/SKILL\.md: out of date; run: .*--write/);
    writeAdapters(root);
    expect(readAdapter(root, 'alpha')).toContain('Use when the new description applies.');
    expect(checkAgentSkills(root)).toEqual([]);
  });

  it('accepts a CRLF checkout of an up-to-date adapter (Windows core.autocrlf)', () => {
    const root = fixture({ alpha: skill('alpha').replace(/\n/g, '\r\n') });
    writeAdapters(root, ['alpha']);
    fs.writeFileSync(adapterPath(root, 'alpha'), readAdapter(root, 'alpha').replace(/\n/g, '\r\n'));
    expect(checkAgentSkills(root)).toEqual([]);
  });

  it('rejects symlinked adapters, which the PR trust boundary refuses, and orphans', () => {
    const root = fixture({ alpha: skill('alpha') });
    fs.symlinkSync('../../.agents/skills/alpha', path.join(root, '.claude/skills/alpha'), 'dir');
    fs.mkdirSync(path.join(root, '.claude/skills/orphan'));
    const problems = checkAgentSkills(root).join('\n');
    expect(problems).toMatch(/alpha: must be a generated folder, not a symlink/);
    expect(problems).toMatch(/orphan: no canonical/);
  });

  it('reports an adapter with no SKILL.md as out of date', () => {
    const root = fixture({ alpha: skill('alpha') });
    fs.mkdirSync(path.join(root, '.claude/skills/alpha'));
    expect(checkAgentSkills(root).join()).toMatch(/alpha\/SKILL\.md: out of date/);
  });
});

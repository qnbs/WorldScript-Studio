import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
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
/**
 * A temporary repository. Layout tests name skills freely, so by default every fixture skill is
 * pinned in skills-lock.json like a vendored one; pass `vendored` to test the naming rule.
 */
function fixture(skills: Record<string, string>, vendored: string[] = Object.keys(skills)): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-skills-'));
  tmpRoots.push(root);
  for (const [name, text] of Object.entries(skills)) {
    fs.mkdirSync(path.join(root, '.agents/skills', name), { recursive: true });
    fs.writeFileSync(path.join(root, '.agents/skills', name, 'SKILL.md'), text);
  }
  fs.mkdirSync(path.join(root, '.claude/skills'), { recursive: true });
  const pinned = Object.fromEntries(vendored.map((name) => [name, { source: 'upstream/skills' }]));
  fs.writeFileSync(
    path.join(root, 'skills-lock.json'),
    JSON.stringify({ version: 1, skills: pinned }),
  );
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

describe('frontmatter YAML', () => {
  const yamlDescription = (text: string) => {
    const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
    return (parseYaml(block) as { description?: string }).description;
  };

  it('rejects unquoted values a YAML parser would truncate or refuse', () => {
    // " #" starts a YAML comment: a real parser silently cuts the description at "GH".
    expect(
      validateSkill('demo', skill('demo', 'Use for evidence on GH #1293 work.')).join(),
    ).toMatch(/"description" is not plain YAML; quote it/);
    // ": " inside an unquoted value is a YAML syntax error.
    expect(
      validateSkill('demo', skill('demo', 'Use when editing: locale strings.')).join(),
    ).toMatch(/not plain YAML/);
    expect(validateSkill('demo', skill('demo', '- Use when listing.')).join()).toMatch(
      /not plain YAML/,
    );
    expect(validateSkill('demo', skill('demo', '"Use when editing: GH #1293."'))).toEqual([]);
    // Quoting is read only where it is unambiguous; escapes are left to a real parser.
    expect(validateSkill('demo', skill('demo', '"Use \\"quoted\\" words."')).join()).toMatch(
      /not plain YAML/,
    );
    expect(validateSkill('demo', skill('demo', "'Use it's way.'")).join()).toMatch(
      /not plain YAML/,
    );
  });

  it('reads every value it accepts exactly as a real YAML parser does', () => {
    const accepted = [
      skill('demo'),
      skill('demo', '"Use when editing: GH #1293."'),
      skill('demo', "'Use when it is the team''s call.'"),
      '---\nname: demo\ndescription: >\n  Use when the description\n  spans lines.\n---\n',
      '---\nname: demo\ndescription: >\n  Use when one\n  paragraph\n\n  meets another.\n---\n',
      '---\nname: demo\ndescription: |\n  Use when\n  testing.\n---\n',
      ...fs
        .readdirSync(path.join(repoRoot, '.agents/skills'))
        .map((name) =>
          fs.readFileSync(path.join(repoRoot, '.agents/skills', name, 'SKILL.md'), 'utf8'),
        ),
    ];
    for (const text of accepted) {
      expect(validateSkill(parseFrontmatter(text)?.name ?? '', text)).toEqual([]);
      expect(parseFrontmatter(text)?.description).toBe(yamlDescription(text)?.trim());
    }
  });
});

describe('frontmatter edge cases', () => {
  it('rejects an unclosed quote, duplicate keys and text fields YAML reads as data', () => {
    expect(validateSkill('demo', skill('demo', '"unfinished')).join()).toMatch(/not plain YAML/);
    const duplicate = '---\nname: demo\ndescription: Use first.\ndescription: Use second.\n---\n';
    expect(validateSkill('demo', duplicate).join()).toMatch(/"description" appears more than once/);
    expect(validateSkill('123', skill('123')).join()).toMatch(/"name" must be text; quote it/);
    expect(validateSkill('demo', skill('demo', 'true')).join()).toMatch(
      /"description" must be text/,
    );
    expect(validateSkill('demo', skill('demo', '"true"'))).toEqual([]);
  });

  it('measures every paragraph of a block description, as YAML folds it', () => {
    const paragraph = 'word '.repeat(110).trim();
    const folded = `---\nname: demo\ndescription: >\n  ${paragraph}\n\n  ${paragraph}\n---\n`;
    expect(parseFrontmatter(folded)?.description).toBe(`${paragraph}\n${paragraph}`);
    expect(validateSkill('demo', folded).join()).toMatch(/1-1024 characters \(has 1099\)/);
    const literal = '---\nname: demo\ndescription: |\n  Use when\n  testing.\n---\n';
    expect(parseFrontmatter(literal)?.description).toBe('Use when\ntesting.');
    const uneven = '---\nname: demo\ndescription: >\n  Use when\n    indented.\n---\n';
    expect(validateSkill('demo', uneven).join()).toMatch(/not plain YAML/);
  });

  it('counts lines without the final newline, so exactly 500 lines pass', () => {
    const header = skill('demo');
    const atLimit = header + 'line\n'.repeat(500 - header.split('\n').length + 1);
    expect(atLimit.replace(/\n$/, '').split('\n')).toHaveLength(500);
    expect(validateSkill('demo', atLimit)).toEqual([]);
    expect(validateSkill('demo', `${atLimit}line\n`).join()).toMatch(/has 501 lines/);
  });
});

describe('repository skill names', () => {
  it('requires the worldscript- prefix unless skills-lock.json pins the skill as vendored', () => {
    const root = fixture(
      { demo: skill('demo'), 'worldscript-demo': skill('worldscript-demo') },
      [],
    );
    expect(checkAgentSkills(root).join()).toMatch(
      /demo: repository skills are named worldscript-<topic>/,
    );
    expect(checkAgentSkills(root).join()).not.toMatch(/worldscript-demo:/);
    const pinned = fixture({ demo: skill('demo') }, ['demo']);
    expect(checkAgentSkills(pinned)).toEqual([]);
    fs.writeFileSync(path.join(pinned, 'skills-lock.json'), '{ not json');
    expect(checkAgentSkills(pinned)).toEqual(['skills-lock.json: not valid JSON']);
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

  it('rejects symlinked canonical skills, skill files and skill roots', () => {
    const elsewhere = fixture({ alpha: skill('alpha') });
    const root = fixture({});
    fs.mkdirSync(path.join(root, '.agents/skills'), { recursive: true });
    fs.symlinkSync(
      path.join(elsewhere, '.agents/skills/alpha'),
      path.join(root, '.agents/skills/alpha'),
      'dir',
    );
    expect(checkAgentSkills(root).join()).toMatch(
      /\.agents\/skills\/alpha: must be a plain file or folder, not a symlink/,
    );

    const fileLinked = fixture({ beta: skill('beta') });
    writeAdapters(fileLinked, ['beta']);
    fs.rmSync(adapterPath(fileLinked, 'beta'));
    fs.symlinkSync(
      path.join(fileLinked, '.agents/skills/beta/SKILL.md'),
      adapterPath(fileLinked, 'beta'),
    );
    expect(checkAgentSkills(fileLinked).join()).toMatch(
      /beta\/SKILL\.md: must be a generated folder, not a symlink/,
    );

    const rootLinked = fixture({ gamma: skill('gamma') });
    fs.rmSync(path.join(rootLinked, '.claude/skills'), { recursive: true });
    fs.symlinkSync(
      path.join(rootLinked, '.agents/skills'),
      path.join(rootLinked, '.claude/skills'),
      'dir',
    );
    expect(checkAgentSkills(rootLinked)).toEqual([
      '.claude/skills: must be a plain folder, not a symlink',
    ]);
  });

  it('reports an adapter with no SKILL.md as out of date', () => {
    const root = fixture({ alpha: skill('alpha') });
    fs.mkdirSync(path.join(root, '.claude/skills/alpha'));
    expect(checkAgentSkills(root).join()).toMatch(/alpha\/SKILL\.md: out of date/);
  });
});

describe('writeAdapters refuses before it writes', () => {
  const canonicalOf = (root: string, name: string) =>
    fs.readFileSync(path.join(root, '.agents/skills', name, 'SKILL.md'), 'utf8');

  it('refuses a requested name without a canonical skill instead of skipping it', () => {
    const root = fixture({ alpha: skill('alpha') });
    expect(() => writeAdapters(root, ['alhpa'])).toThrow(
      /"alhpa" has no \.agents\/skills\/alhpa\/SKILL\.md/,
    );
    expect(fs.existsSync(adapterPath(root, 'alpha'))).toBe(false);
  });

  it('rejects a name with path segments, which would resolve to a canonical skill', () => {
    const root = fixture({ alpha: skill('alpha') });
    const before = canonicalOf(root, 'alpha');
    expect(() => writeAdapters(root, ['../../.agents/skills/alpha'])).toThrow(
      /is not a skill name/,
    );
    expect(canonicalOf(root, 'alpha')).toBe(before);
  });

  it('never writes through a symlinked adapter file or adapter root', () => {
    const fileLinked = fixture({ alpha: skill('alpha') });
    fs.mkdirSync(path.join(fileLinked, '.claude/skills/alpha'));
    fs.symlinkSync(
      path.join(fileLinked, '.agents/skills/alpha/SKILL.md'),
      adapterPath(fileLinked, 'alpha'),
    );
    const before = canonicalOf(fileLinked, 'alpha');
    expect(() => writeAdapters(fileLinked)).toThrow(/alpha\/SKILL\.md is a symlink/);
    expect(canonicalOf(fileLinked, 'alpha')).toBe(before);

    const rootLinked = fixture({ beta: skill('beta') });
    fs.rmSync(path.join(rootLinked, '.claude/skills'), { recursive: true });
    fs.symlinkSync(
      path.join(rootLinked, '.agents/skills'),
      path.join(rootLinked, '.claude/skills'),
      'dir',
    );
    const beforeBeta = canonicalOf(rootLinked, 'beta');
    expect(() => writeAdapters(rootLinked, ['beta'])).toThrow(/\.claude\/skills is a symlink/);
    expect(canonicalOf(rootLinked, 'beta')).toBe(beforeBeta);
  });

  it('refuses a symlinked .claude or .agents ancestor, which would lead outside the repository', () => {
    for (const ancestor of ['.claude', '.agents']) {
      const outside = fixture({ alpha: skill('alpha') });
      const root = fixture({ alpha: skill('alpha') });
      const before = canonicalOf(outside, 'alpha');
      fs.rmSync(path.join(root, ancestor), { recursive: true });
      // The ancestor leads into another tree that holds a matching skills folder.
      fs.symlinkSync(path.join(outside, ancestor), path.join(root, ancestor), 'dir');
      expect(checkAgentSkills(root)).toContain(
        `${ancestor}: must be a plain folder, not a symlink`,
      );
      expect(() => writeAdapters(root, ['alpha'])).toThrow(new RegExp(`${ancestor} is a symlink`));
      expect(canonicalOf(outside, 'alpha')).toBe(before);
      expect(fs.existsSync(adapterPath(outside, 'alpha'))).toBe(false);
    }
  });
});

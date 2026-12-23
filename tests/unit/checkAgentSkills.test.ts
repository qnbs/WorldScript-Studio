import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import {
  adapterFor,
  checkAgentSkills,
  hashSkillFiles,
  parseFrontmatter,
  skillFolderHash,
  validateSkill,
  writeAdapters,
} from '../../scripts/check-agent-skills.mjs';

const repoRoot = path.resolve(__dirname, '../..');
const skill = (name: string, description = 'Use when testing the agent skills checker.') =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`;

let tmpRoots: string[] = [];
type SkillsLock = { version: number; skills: Record<string, Record<string, unknown>> };
/** A temporary repository; `vendored` names skills to pin in skills-lock.json. */
function fixture(skills: Record<string, string>, vendored: string[] = []): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-skills-'));
  tmpRoots.push(root);
  for (const [name, text] of Object.entries(skills)) {
    fs.mkdirSync(path.join(root, '.agents/skills', name), { recursive: true });
    fs.writeFileSync(path.join(root, '.agents/skills', name, 'SKILL.md'), text);
  }
  fs.mkdirSync(path.join(root, '.claude/skills'), { recursive: true });
  // Pinned at their current content, as `skills add` records them.
  const pinned: SkillsLock['skills'] = {};
  for (const name of vendored) {
    pinned[name] = {
      source: 'upstream/skills',
      commit: 'a'.repeat(40),
      sourceType: 'github',
      computedHash: skillFolderHash(path.join(root, '.agents/skills', name)),
    };
  }
  if (vendored.length > 0)
    fs.writeFileSync(
      path.join(root, 'skills-lock.json'),
      JSON.stringify({ version: 2, skills: pinned }),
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
      '---\nname: demo\ndescription: |-\n  Use when one line\n\n  meets another.\n---\n',
      // Trailing whitespace after a single-line value ends it; YAML never keeps it.
      skill('demo', 'Use when testing.   '),
      skill('demo', '"Use when testing."  '),
      ...fs
        .readdirSync(path.join(repoRoot, '.agents/skills'))
        .map((name) =>
          fs.readFileSync(path.join(repoRoot, '.agents/skills', name, 'SKILL.md'), 'utf8'),
        ),
    ];
    for (const text of accepted) {
      expect(validateSkill(parseFrontmatter(text)?.name ?? '', text)).toEqual([]);
      // Exact equality; the one allowed difference is the final newline of clip chomping.
      expect(parseFrontmatter(text)?.description).toBe(yamlDescription(text)?.replace(/\n$/, ''));
    }
  });

  it('refuses block whitespace it cannot read exactly, so no description escapes the limit', () => {
    // #1400: YAML keeps the 24 trailing spaces, so this description has 1,025 characters.
    const padded = `---\nname: demo\ndescription: |-\n  ${'a'.repeat(500)}${' '.repeat(24)}\n  ${'b'.repeat(500)}\n---\n`;
    expect(yamlDescription(padded)).toHaveLength(1025);
    expect(validateSkill('demo', padded).join()).toMatch(
      /"description" has trailing whitespace inside a block value/,
    );
    const blankWithSpaces = '---\nname: demo\ndescription: |\n  Use when\n    \n  testing.\n---\n';
    expect(validateSkill('demo', blankWithSpaces).join()).toMatch(/trailing whitespace/);
    const tabbed = '---\nname: demo\ndescription: |\n\tUse when testing.\n---\n';
    expect(validateSkill('demo', tabbed).join()).toMatch(/indents a block value with a tab/);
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
    expect(validateSkill('demo', uneven).join()).toMatch(/indents a block value unevenly/);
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
    // QNBS-v3: the one short name the maintainer chose, so /verify works.
    expect(checkAgentSkills(fixture({ verify: skill('verify') }, []))).toEqual([]);
    const pinned = fixture({ demo: skill('demo') }, ['demo']);
    expect(checkAgentSkills(pinned)).toEqual([]);
    fs.writeFileSync(path.join(pinned, 'skills-lock.json'), '{ not json');
    expect(checkAgentSkills(pinned)).toEqual(['skills-lock.json: not valid JSON']);
  });
});

describe('vendored skills pinned in skills-lock.json', () => {
  it('computes computedHash exactly like the skills CLI (its published test vectors)', () => {
    expect(hashSkillFiles([])).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(hashSkillFiles([{ path: 'SKILL.md', content: '# hi\n' }])).toBe(
      '93c36952d8843b33e68ae970ebabcc03e1687c9bb0dd1ecaf357060318952f55',
    );
    const files = [
      { path: 'docs/b.md', content: 'b\n' },
      { path: 'SKILL.md', content: 'a\n' },
    ];
    const vector = 'b22c4d22aa319d2924312fa18fcbfedc88fa89c74dbd8f298c683e1caf7b7f24';
    expect(hashSkillFiles(files)).toBe(vector);
    // A Windows checkout (core.autocrlf) hashes like the pinned LF copy.
    expect(
      hashSkillFiles(files.map((f) => ({ ...f, content: f.content.replaceAll('\n', '\r\n') }))),
    ).toBe(vector);
  });

  it('hashes a skill folder without the files the skills CLI excludes', () => {
    const root = fixture({ demo: '# hi\n' });
    const dir = path.join(root, '.agents/skills/demo');
    fs.writeFileSync(path.join(dir, 'metadata.json'), '{}');
    for (const excluded of ['.git', '__pycache__', '__pypackages__']) {
      fs.mkdirSync(path.join(dir, excluded));
      fs.writeFileSync(path.join(dir, excluded, 'x'), 'x');
    }
    expect(skillFolderHash(dir)).toBe(
      '93c36952d8843b33e68ae970ebabcc03e1687c9bb0dd1ecaf357060318952f55',
    );
  });

  it('keeps the repository copy of typesafe-ai identical to upstream v0.6.2 apart from the overlay', () => {
    const dir = path.join(repoRoot, '.agents/skills/typesafe-ai');
    const upstreamFiles = [
      { path: 'LICENSE', content: fs.readFileSync(path.join(dir, 'LICENSE')) },
      { path: 'SKILL.md', content: fs.readFileSync(path.join(dir, 'SKILL.md')) },
    ];
    // computedHash of skills/typesafe-ai at typesafe-ai/skills@302eea66 (v0.6.2), recomputed from upstream.
    expect(hashSkillFiles(upstreamFiles)).toBe(
      'a6d55f954bdee91ffcb208c42fe31cfba71594bc4d6bf63c0fed22bdb81df3d9',
    );
    const overlay = fs.readFileSync(path.join(dir, 'agents/openai.yaml'), 'utf8');
    expect(parseYaml(overlay)).toEqual({ policy: { allow_implicit_invocation: false } });
    const listed = fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }).sort().join(',');
    expect(listed.replaceAll(path.sep, '/')).toBe('LICENSE,SKILL.md,agents,agents/openai.yaml');
  });

  it('flags a vendored file edited after pinning, and a pin without its upstream commit', () => {
    const root = fixture({ demo: skill('demo') }, ['demo']);
    expect(checkAgentSkills(root)).toEqual([]);
    fs.appendFileSync(path.join(root, '.agents/skills/demo/SKILL.md'), '\nA local rule.\n');
    expect(checkAgentSkills(root).join()).toMatch(
      /\.agents\/skills\/demo: differs from the copy pinned in skills-lock\.json/,
    );
    const unpinned = fixture({ demo: skill('demo') }, ['demo']);
    const unpinnedLock = path.join(unpinned, 'skills-lock.json');
    const lock = JSON.parse(fs.readFileSync(unpinnedLock, 'utf8')) as SkillsLock;
    delete lock.skills['demo']?.['commit'];
    fs.writeFileSync(unpinnedLock, JSON.stringify(lock));
    expect(checkAgentSkills(unpinned)).toEqual([
      'demo: skills-lock.json must pin the upstream commit as a 40-character SHA',
    ]);
    // Without a known source type the pin cannot be classified, so it is refused, not trusted.
    // A null entry is reported, not dereferenced.
    fs.writeFileSync(unpinnedLock, JSON.stringify({ ...lock, skills: { demo: null } }));
    expect(checkAgentSkills(unpinned)).toEqual(['demo: skills-lock.json entry needs a source']);
    for (const [field, value, problem] of [
      ['sourceType', undefined, 'sourceType "undefined" is not one the skills CLI writes'],
      ['sourceType', 'ftp', 'sourceType "ftp" is not one the skills CLI writes'],
      ['source', '', 'entry needs a source'],
      ['computedHashScope', 'skill-file', 'computedHashScope is not supported'],
    ] as const) {
      fs.writeFileSync(
        unpinnedLock,
        JSON.stringify({ ...lock, skills: { demo: { ...lock.skills['demo'], [field]: value } } }),
      );
      expect(checkAgentSkills(unpinned)).toEqual([
        `demo: skills-lock.json ${problem}${field === 'computedHashScope' ? '; pin the whole skill folder' : ''}`,
      ]);
    }
  });

  it('refuses a v1 lock, a pin without its folder, a bad pinned name and symlinks inside', () => {
    const root = fixture({ demo: skill('demo') }, ['demo']);
    const lockPath = path.join(root, 'skills-lock.json');
    const original = fs.readFileSync(lockPath, 'utf8');
    const lock = JSON.parse(original) as SkillsLock;
    fs.writeFileSync(lockPath, JSON.stringify({ ...lock, version: 1 }));
    expect(checkAgentSkills(root)).toEqual([
      'skills-lock.json: version 1 is not 2, which pins the upstream commit',
    ]);
    const demo = lock.skills['demo'] ?? {};
    fs.writeFileSync(
      lockPath,
      JSON.stringify({ ...lock, skills: { ...lock.skills, gone: demo, '../x': demo } }),
    );
    expect(checkAgentSkills(root)).toEqual([
      'skills-lock.json: "gone" is pinned, but .agents/skills/gone is missing',
      'skills-lock.json: "../x" is not a skill name',
    ]);
    fs.writeFileSync(lockPath, original);
    fs.symlinkSync(os.tmpdir(), path.join(root, '.agents/skills/demo/outside'), 'dir');
    expect(checkAgentSkills(root)).toEqual([
      '.agents/skills/demo: a vendored skill must not contain symlinks',
    ]);
  });
});

describe('Claude adapters', () => {
  it('carry the canonical frontmatter verbatim and point to the canonical skill', () => {
    const canonical = skill(
      'worldscript-alpha',
      'Use when the worldscript-alpha workflow applies.',
    );
    const adapter = adapterFor('worldscript-alpha', canonical);
    expect(parseFrontmatter(adapter)).toEqual(parseFrontmatter(canonical));
    expect(adapter).toContain('Read `.agents/skills/worldscript-alpha/SKILL.md`');
    expect(adapter).not.toContain('# worldscript-alpha');
  });

  it('are written for existing adapters plus named skills, never for every canonical skill', () => {
    const root = fixture(
      {
        'worldscript-alpha': skill('worldscript-alpha'),
        'worldscript-beta': skill('worldscript-beta'),
        deferred: skill('deferred'),
      },
      ['deferred'],
    );
    expect(writeAdapters(root, ['worldscript-alpha'])).toEqual(['worldscript-alpha']);
    expect(writeAdapters(root, ['worldscript-beta']).sort()).toEqual([
      'worldscript-alpha',
      'worldscript-beta',
    ]);
    // A canonical skill without an adapter stays Codex-only (such as a deferred vendor skill).
    expect(fs.existsSync(adapterPath(root, 'deferred'))).toBe(false);
    expect(checkAgentSkills(root)).toEqual([]);
  });

  it('flags an adapter that drifted from its canonical skill until it is regenerated', () => {
    const root = fixture({ 'worldscript-alpha': skill('worldscript-alpha') });
    writeAdapters(root, ['worldscript-alpha']);
    const canonical = path.join(root, '.agents/skills/worldscript-alpha/SKILL.md');
    fs.writeFileSync(
      canonical,
      skill('worldscript-alpha', 'Use when the new description applies.'),
    );
    expect(checkAgentSkills(root).join()).toMatch(
      /worldscript-alpha\/SKILL\.md: out of date; run: .*--write/,
    );
    writeAdapters(root);
    expect(readAdapter(root, 'worldscript-alpha')).toContain(
      'Use when the new description applies.',
    );
    expect(checkAgentSkills(root)).toEqual([]);
  });

  it('accepts a CRLF checkout of an up-to-date adapter (Windows core.autocrlf)', () => {
    const root = fixture({
      'worldscript-alpha': skill('worldscript-alpha').replace(/\n/g, '\r\n'),
    });
    writeAdapters(root, ['worldscript-alpha']);
    fs.writeFileSync(
      adapterPath(root, 'worldscript-alpha'),
      readAdapter(root, 'worldscript-alpha').replace(/\n/g, '\r\n'),
    );
    expect(checkAgentSkills(root)).toEqual([]);
  });

  it('rejects symlinked adapters, which the PR trust boundary refuses, and orphans', () => {
    const root = fixture({ 'worldscript-alpha': skill('worldscript-alpha') });
    fs.symlinkSync(
      '../../.agents/skills/worldscript-alpha',
      path.join(root, '.claude/skills/worldscript-alpha'),
      'dir',
    );
    fs.mkdirSync(path.join(root, '.claude/skills/orphan'));
    const problems = checkAgentSkills(root).join('\n');
    expect(problems).toMatch(/worldscript-alpha: must be a generated folder, not a symlink/);
    expect(problems).toMatch(/orphan: no canonical/);
  });

  it('rejects symlinked canonical skills, skill files and skill roots', () => {
    const elsewhere = fixture({ 'worldscript-alpha': skill('worldscript-alpha') });
    const root = fixture({});
    fs.mkdirSync(path.join(root, '.agents/skills'), { recursive: true });
    fs.symlinkSync(
      path.join(elsewhere, '.agents/skills/worldscript-alpha'),
      path.join(root, '.agents/skills/worldscript-alpha'),
      'dir',
    );
    expect(checkAgentSkills(root).join()).toMatch(
      /\.agents\/skills\/worldscript-alpha: must be a plain file or folder, not a symlink/,
    );

    const fileLinked = fixture({ 'worldscript-beta': skill('worldscript-beta') });
    writeAdapters(fileLinked, ['worldscript-beta']);
    fs.rmSync(adapterPath(fileLinked, 'worldscript-beta'));
    fs.symlinkSync(
      path.join(fileLinked, '.agents/skills/worldscript-beta/SKILL.md'),
      adapterPath(fileLinked, 'worldscript-beta'),
    );
    expect(checkAgentSkills(fileLinked).join()).toMatch(
      /worldscript-beta\/SKILL\.md: must be a generated folder, not a symlink/,
    );

    const rootLinked = fixture({ 'worldscript-gamma': skill('worldscript-gamma') });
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
    const root = fixture({ 'worldscript-alpha': skill('worldscript-alpha') });
    fs.mkdirSync(path.join(root, '.claude/skills/worldscript-alpha'));
    expect(checkAgentSkills(root).join()).toMatch(/worldscript-alpha\/SKILL\.md: out of date/);
  });
});

describe('writeAdapters refuses before it writes', () => {
  const canonicalOf = (root: string, name: string) =>
    fs.readFileSync(path.join(root, '.agents/skills', name, 'SKILL.md'), 'utf8');

  it('refuses a requested name without a canonical skill instead of skipping it', () => {
    const root = fixture({ 'worldscript-alpha': skill('worldscript-alpha') });
    expect(() => writeAdapters(root, ['worldscript-alhpa'])).toThrow(
      /"worldscript-alhpa" has no \.agents\/skills\/worldscript-alhpa\/SKILL\.md/,
    );
    expect(fs.existsSync(adapterPath(root, 'worldscript-alpha'))).toBe(false);
  });

  it('rejects a name with path segments, which would resolve to a canonical skill', () => {
    const root = fixture({ 'worldscript-alpha': skill('worldscript-alpha') });
    const before = canonicalOf(root, 'worldscript-alpha');
    expect(() => writeAdapters(root, ['../../.agents/skills/worldscript-alpha'])).toThrow(
      /is not a skill name/,
    );
    expect(canonicalOf(root, 'worldscript-alpha')).toBe(before);
  });

  it('never writes through a symlinked adapter file or adapter root', () => {
    const fileLinked = fixture({ 'worldscript-alpha': skill('worldscript-alpha') });
    fs.mkdirSync(path.join(fileLinked, '.claude/skills/worldscript-alpha'));
    fs.symlinkSync(
      path.join(fileLinked, '.agents/skills/worldscript-alpha/SKILL.md'),
      adapterPath(fileLinked, 'worldscript-alpha'),
    );
    const before = canonicalOf(fileLinked, 'worldscript-alpha');
    expect(() => writeAdapters(fileLinked)).toThrow(/worldscript-alpha\/SKILL\.md is a symlink/);
    expect(canonicalOf(fileLinked, 'worldscript-alpha')).toBe(before);

    const rootLinked = fixture({ 'worldscript-beta': skill('worldscript-beta') });
    fs.rmSync(path.join(rootLinked, '.claude/skills'), { recursive: true });
    fs.symlinkSync(
      path.join(rootLinked, '.agents/skills'),
      path.join(rootLinked, '.claude/skills'),
      'dir',
    );
    const beforeBeta = canonicalOf(rootLinked, 'worldscript-beta');
    expect(() => writeAdapters(rootLinked, ['worldscript-beta'])).toThrow(
      /\.claude\/skills is a symlink/,
    );
    expect(canonicalOf(rootLinked, 'worldscript-beta')).toBe(beforeBeta);
  });

  it('refuses a symlinked .claude or .agents ancestor, which would lead outside the repository', () => {
    for (const ancestor of ['.claude', '.agents']) {
      const outside = fixture({ 'worldscript-alpha': skill('worldscript-alpha') });
      const root = fixture({ 'worldscript-alpha': skill('worldscript-alpha') });
      const before = canonicalOf(outside, 'worldscript-alpha');
      fs.rmSync(path.join(root, ancestor), { recursive: true });
      // The ancestor leads into another tree that holds a matching skills folder.
      fs.symlinkSync(path.join(outside, ancestor), path.join(root, ancestor), 'dir');
      expect(checkAgentSkills(root)).toContain(
        `${ancestor}: must be a plain folder, not a symlink`,
      );
      expect(() => writeAdapters(root, ['worldscript-alpha'])).toThrow(
        new RegExp(`${ancestor} is a symlink`),
      );
      expect(canonicalOf(outside, 'worldscript-alpha')).toBe(before);
      expect(fs.existsSync(adapterPath(outside, 'worldscript-alpha'))).toBe(false);
    }
  });
});

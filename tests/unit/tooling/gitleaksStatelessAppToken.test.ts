import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Scope: this pins the regex of the added gitleaks rule, compiled in JavaScript. The expression uses
// only syntax that Go's RE2 reads the same way, but the gitleaks scan in CI stays the authoritative
// check of the real tool. Every token here is synthetic, generated at run time, and never a credential;
// no token literal is stored in the repository, so the scan of this file finds nothing.

const RULE_ID = 'github-app-installation-token-stateless';
const config = readFileSync(resolve(process.cwd(), '.gitleaks.toml'), 'utf8');

function ruleRegex(): RegExp {
  const block = config.split('[[rules]]').find((part) => part.includes(`id = "${RULE_ID}"`));
  const source = block?.match(/^regex = '''(.+)'''$/m)?.[1];
  if (!source) throw new Error(`.gitleaks.toml has no regex for rule ${RULE_ID}`);
  return new RegExp(source, 'g');
}

const PREFIX = 'ghs_';
const base64url = (bytes: number) => randomBytes(bytes).toString('base64url');
const alphanumeric = (length: number) =>
  randomBytes(length * 2)
    .toString('base64')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, length);

/** A token of the legacy shape: the prefix and 36 alphanumerics, 40 characters in all. */
const legacyToken = () => `${PREFIX}${alphanumeric(36)}`;

/** A token of the stateless shape (prefix, app id, JWT) padded to exactly `length` characters. */
function statelessToken(length: number): string {
  const head = `${PREFIX}1234567_${Buffer.from('{"alg":"RS256","typ":"JWT"}').toString('base64url')}.`;
  const rest = length - head.length - 1;
  const payload = base64url(rest).slice(0, Math.floor((rest * 2) / 3));
  const signature = base64url(rest).slice(0, rest - payload.length);
  return `${head}${payload}.${signature}`;
}

const contexts: Record<string, (token: string) => string> = {
  dotenv: (token) => `GITHUB_TOKEN=${token}\n`,
  yamlHeader: (token) => `auth:\n  header: "Authorization: Bearer ${token}"\n`,
  json: (token) => JSON.stringify({ token, note: 'synthetic' }),
};

describe('gitleaks rule for GitHub App installation tokens', () => {
  it('keeps every default gitleaks rule active', () => {
    expect(config).toMatch(/^useDefault = true$/m);
  });

  const tokens: Array<[string, string]> = [
    ['legacy 40', legacyToken()],
    ...[255, 520, 1024, 4096].map((length): [string, string] => [
      `stateless ${length}`,
      statelessToken(length),
    ]),
  ];

  it.each(tokens)('builds the %s fixture at its exact length', (label, token) => {
    const length = Number(label.split(' ')[1]);
    expect(token).toHaveLength(length);
  });

  for (const [context, wrap] of Object.entries(contexts)) {
    it.each(tokens)(`detects the whole %s token in ${context}`, (_label, token) => {
      const matches = [...wrap(token).matchAll(ruleRegex())].map((match) => match[0]);
      expect(matches).toEqual([token]);
    });
  }

  it.each([
    ['too short', `${PREFIX}${alphanumeric(35)}`],
    ['another prefix', `ghx_${alphanumeric(36)}`],
    ['prefix only', PREFIX],
    ['space inside', `${PREFIX}${alphanumeric(20)} ${alphanumeric(20)}`],
  ])('does not report a malformed value (%s)', (_label, value) => {
    expect([...value.matchAll(ruleRegex())]).toEqual([]);
  });
});

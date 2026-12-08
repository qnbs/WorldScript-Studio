import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// A credential, not a name that merely starts with a prefix: every GitHub token prefix followed by a token body
// (36+ characters covers legacy and stateless installation tokens). No \b, so a token embedded after a word
// character (feature_ghp_…) is still caught; a short branch name such as ghs_fix is not a credential.
const GITHUB_CREDENTIAL = /Bearer |gh[pousr]_[A-Za-z0-9._-]{36,}|github_pat_[A-Za-z0-9_]{22,}/i;

describe('cursor-cloud-doctor.mjs', () => {
  const script = resolve(process.cwd(), 'scripts/cursor-cloud-doctor.mjs');

  it('emits JSON with expected diagnostic keys and no secret-shaped fields', () => {
    const raw = execFileSync(process.execPath, [script, '--json'], {
      encoding: 'utf8',
      timeout: 20_000,
      maxBuffer: 1024 * 1024,
      env: { ...process.env, CURSOR_CLOUD_DOCTOR_OFFLINE: '1', GIT_TERMINAL_PROMPT: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const summary = JSON.parse(raw) as Record<string, unknown>;
    expect(summary['head']).toEqual(expect.any(String));
    expect(summary['worktreeClean']).toEqual(expect.any(Boolean));
    expect(summary['gitTransport']).toEqual(expect.any(String));
    expect(summary['ghApi']).toEqual('offline-skipped');
    expect(JSON.stringify(summary)).not.toMatch(GITHUB_CREDENTIAL);
  });

  it('recognises embedded and stateless tokens but not short prefix names', () => {
    // Synthetic values built at run time; none is a credential.
    const body = 'A1b2C3d4'.repeat(5);
    expect(`feature_${'ghp'}_${body}`).toMatch(GITHUB_CREDENTIAL);
    expect(`${'ghs'}_1234567_eyJ${body}.${body}.${body}`).toMatch(GITHUB_CREDENTIAL);
    expect(`${'github'}_pat_${'A1_'.repeat(30)}`).toMatch(GITHUB_CREDENTIAL);
    expect('ghs_fix-branch').not.toMatch(GITHUB_CREDENTIAL);
    expect('refs/heads/ghp_short').not.toMatch(GITHUB_CREDENTIAL);
  });
});

// QNBS-v3: superseded Production deployments are deletable since the owner decision of 2026-12-23 (#627); these tests pin what must never be.
import assert from 'node:assert/strict';
import test from 'node:test';
import { runRetention } from '../../../scripts/vercel-retention/apply.mjs';
import { removeAlias } from '../../../scripts/vercel-retention/provider.mjs';
import {
  aliasEntry,
  MAIN,
  makeDeps,
  production,
  sha,
  standardWorld,
} from './support/vercelRetentionFixture.mjs';

const run = (world, mode = 'reconcile') => runRetention(makeDeps(world), mode);
const ids = (world) => world.deployments.map((deployment) => deployment.uid);

// The live deployment, five superseded ones (newest first) and no preview.
function productionWorld() {
  const world = standardWorld();
  const older = [1, 2, 3, 4, 5].map((n) =>
    production(`dpl_p${n}`, sha(0x100 + n), { created: 5000 - n }),
  );
  world.deployments = [world.deployments[0], ...older];
  world.aliases = world.aliases.filter((entry) => entry.deploymentId === 'dpl_prod');
  world.prs = [];
  return world;
}
const patch = (world, id, change) =>
  Object.assign(
    world.deployments.find((deployment) => deployment.uid === id),
    change,
  );

test('keeps the newest three Production deployments and deletes the older ones', async () => {
  const world = productionWorld();
  const summary = await run(world);
  assert.deepEqual(summary.deleted, ['dpl_p3', 'dpl_p4', 'dpl_p5']);
  assert.deepEqual(ids(world), ['dpl_prod', 'dpl_p1', 'dpl_p2']);
  assert.equal(summary.safeProduction, 3);
  assert.equal(summary.protectedProduction, 3);
  assert.equal(summary.postproof.productionSetStable, true);
  assert.equal(summary.postproof.protectedPresent, '3/3');
  assert.ok(world.writes.every((entry) => entry.startsWith('remove dpl_')));
});

test('a dry-run plans the same deletions without a write', async () => {
  const world = productionWorld();
  const summary = await run(world, 'dry-run');
  assert.equal(summary.safeProduction, 3);
  assert.deepEqual(world.writes, []);
});

const keeps = {
  'a rollback candidate': (world) => patch(world, 'dpl_p5', { isRollbackCandidate: true }),
  'any alias': (world) =>
    world.aliases.push(aliasEntry('release-qnbs-projects.vercel.app', 'dpl_p5', 300)),
  'an explicit hold': (world) => world.holdFile.review.push('dpl_p5'),
  'a build of the current main commit': (world) =>
    patch(world, 'dpl_p5', { meta: { ...world.deployments[5].meta, githubCommitSha: MAIN } }),
  'an unknown rollback state': (world) =>
    patch(world, 'dpl_p5', { isRollbackCandidate: undefined }),
  'an unknown substate': (world) => patch(world, 'dpl_p5', { readySubstate: 'ROLLING' }),
  'a running build': (world) => patch(world, 'dpl_p5', { readyState: 'BUILDING' }),
  'a promoted preview': (world) => patch(world, 'dpl_p5', { target: null }),
  'a custom environment': (world) => patch(world, 'dpl_p5', { customEnvironmentId: 'env_1' }),
  'another project': (world) => patch(world, 'dpl_p5', { projectId: 'prj_other' }),
  'a missing commit': (world) => patch(world, 'dpl_p5', { meta: { githubOrg: 'qnbs' } }),
};
for (const [name, change] of Object.entries(keeps))
  test(`${name} keeps an old Production deployment`, async () => {
    const world = productionWorld();
    change(world);
    const summary = await run(world);
    assert.deepEqual(summary.deleted, ['dpl_p3', 'dpl_p4']);
    assert.ok(ids(world).includes('dpl_p5'));
  });

test('an unclear production deployment counts as unknown, not as protected, and keeps its PR number', async () => {
  const world = productionWorld();
  patch(world, 'dpl_p5', {
    readyState: 'BUILDING',
    meta: { ...world.deployments[5].meta, githubPrId: '7' },
  });
  const summary = await run(world, 'dry-run');
  assert.equal(summary.protectedProduction, 3);
  assert.equal(summary.unknown, 1);
  assert.equal(summary.manifest.find((row) => row.id === 'dpl_p5').pr, '7');
});

test('a failed or unidentified newer deployment does not take a kept slot', async () => {
  const world = productionWorld();
  patch(world, 'dpl_p1', { readyState: 'ERROR' });
  patch(world, 'dpl_p2', { projectId: 'prj_other' });
  const summary = await run(world);
  assert.deepEqual(summary.deleted, ['dpl_p1', 'dpl_p5']);
  for (const kept of ['dpl_prod', 'dpl_p3', 'dpl_p4']) assert.ok(ids(world).includes(kept), kept);
});

test('a deployment that becomes a rollback candidate during the pass is deferred', async () => {
  const world = productionWorld();
  world.hooks.onWrite = (live, args) => {
    if (args[1] === 'dpl_p3') patch(live, 'dpl_p5', { isRollbackCandidate: true });
  };
  const summary = await run(world);
  assert.deepEqual(summary.deleted, ['dpl_p3', 'dpl_p4']);
  assert.deepEqual(summary.reclassified, ['dpl_p5']);
  assert.ok(ids(world).includes('dpl_p5'));
});

test('a kept Production deployment that vanishes during the pass fails the proof', async () => {
  const world = productionWorld();
  world.hooks.onWrite = (live, args) => {
    if (args[1] !== 'dpl_p5') return;
    live.deployments = live.deployments.filter((deployment) => deployment.uid !== 'dpl_p1');
  };
  await assert.rejects(run(world), (error) => {
    assert.equal(error.reason, 'postproof-failed');
    assert.equal(error.summary.postproof.productionSetStable, false);
    return true;
  });
});

test('an alias removal names its host as the approval the CLI requires', () => {
  const seen = [];
  removeAlias({ vercel: (args) => seen.push(args) }, 'a-qnbs-projects.vercel.app');
  assert.deepEqual(seen[0].slice(2, 5), [
    'a-qnbs-projects.vercel.app',
    '--confirm-name',
    'a-qnbs-projects.vercel.app',
  ]);
});

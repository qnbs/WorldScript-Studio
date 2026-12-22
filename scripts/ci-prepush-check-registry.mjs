const routingAuthority = 'scripts/ci-prepush-check-registry.mjs';
const runnerAuthority = 'scripts/ci-prepush-lowend.mjs';
const i18nPolicyFiles = new Set([
  'scripts/check-i18n-keys.mjs',
  'scripts/i18n-locales.mjs',
  'scripts/build-i18n.mjs',
  'scripts/i18n-quality-report.mjs',
]);
const reviewerConfigPaths = new Set([
  '.coderabbit.yaml',
  'cubic.yaml',
  '.codeant/instructions.json',
  '.codeant/review.json',
  '.codescene/code-health-rules.json',
  '.deepsource.toml',
  'codecov.yml',
  'src-tauri/osv-scanner.toml',
  '.pr_agent.toml',
  '.gitguardian.yaml',
  '.github/workflows/ci.yml',
  '.github/workflows/codeql.yml',
  '.github/workflows/reviewer-governance-trust.yml',
  'config/reviewer-registry.json',
  'docs/REVIEWER-GOVERNANCE.md',
  'scripts/check-reviewer-config.mjs',
  'scripts/reviewer-status.mjs',
  'package.json',
]);

// QNBS-v3: not exported — shouldRunAdmissionCheck is the public API, nothing else consumes this.
const admissionCheckRegistry = Object.freeze([
  {
    name: 'i18n',
    matches: (file) =>
      file.startsWith('locales/') ||
      file.startsWith('public/locales/') ||
      i18nPolicyFiles.has(file),
    implementationFiles: new Set([
      routingAuthority,
      runnerAuthority,
      'scripts/ci-prepush-classifier.mjs',
      'scripts/ci-prepush-range-resolver.mjs',
    ]),
  },
  {
    name: 'contentGuard',
    matches: (file) =>
      file === 'scripts/content-guard.mjs' ||
      file.startsWith('community-templates/') ||
      file.startsWith('public/community-templates/'),
    implementationFiles: new Set([
      routingAuthority,
      runnerAuthority,
      'scripts/ci-prepush-classifier.mjs',
      'scripts/ci-prepush-range-resolver.mjs',
    ]),
  },
  {
    name: 'workflowPolicy',
    // QNBS-v3: composite actions carry the same uses:-pin risk as workflows themselves.
    matches: (file) => file.startsWith('.github/workflows/') || file.startsWith('.github/actions/'),
    implementationFiles: new Set([
      routingAuthority,
      runnerAuthority,
      'scripts/ci-prepush-classifier.mjs',
      'scripts/ci-prepush-range-resolver.mjs',
      'scripts/workflow-policy-check.mjs',
    ]),
  },
  {
    name: 'qnbsCommentPolicy',
    // QNBS-v3: mirrors the checker's own governed/comment-style extension sets, case-insensitively.
    matches: (file) => /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|css|rs|cpp|ya?ml)$/i.test(file),
    implementationFiles: new Set([
      routingAuthority,
      runnerAuthority,
      'scripts/ci-prepush-classifier.mjs',
      'scripts/ci-prepush-range-resolver.mjs',
      'scripts/check-qnbs-v3-comments.mjs',
    ]),
  },
  {
    name: 'relatedTests',
    // QNBS-v3: the selector itself narrows to tests that mention a changed file; this only gates whether to ask it.
    matches: (file) => /\.(ts|tsx|mts|cts|mjs|cjs|js|ya?ml|json)$/i.test(file),
    implementationFiles: new Set([
      routingAuthority,
      runnerAuthority,
      'scripts/ci-prepush-classifier.mjs',
      'scripts/ci-prepush-range-resolver.mjs',
      'scripts/ci-prepush-related-tests.mjs',
    ]),
  },
  {
    name: 'visualSurface',
    // QNBS-v3: the visual tests run in English, so other locales cannot change their images.
    matches: (file) =>
      /^(components|constants|contexts|styles)\/.+\.(tsx?|css)$/.test(file) ||
      /^(App\.tsx|index\.(css|html|tsx)|tailwind\.config\.\w+)$/.test(file) ||
      file.startsWith('locales/en/') ||
      file.startsWith('public/fonts/'),
    implementationFiles: new Set(),
  },
  {
    name: 'reviewerConfig',
    matches: (file) => reviewerConfigPaths.has(file),
    implementationFiles: new Set([
      routingAuthority,
      runnerAuthority,
      'scripts/ci-prepush-classifier.mjs',
      'scripts/ci-prepush-range-resolver.mjs',
    ]),
  },
]);

export function shouldRunAdmissionCheck(name, files) {
  const entry = admissionCheckRegistry.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`unknown local admission check: ${name}`);
  return files.some((file) => entry.matches(file) || entry.implementationFiles.has(file));
}

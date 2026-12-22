import { getJestConfig } from '@storybook/test-runner';

/** @type {import('@jest/types').Config.InitialOptions} */
export default {
  ...getJestConfig(),
  // QNBS-v3: the default HTML snapshot serializer pulls in domutils 1.7.0 (GHSA-42h4-gpjh-8xhf); pnpm-workspace.yaml removes its parser, and no story uses snapshots.
  snapshotSerializers: [],
};

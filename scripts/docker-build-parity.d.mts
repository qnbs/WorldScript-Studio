export const PUBLISH_JOB: string;
export const CHECK_JOB: string;
export const BUNDLE_CHECK: string;
export const DESTINATION_INPUTS: readonly string[];
export const BUILDX_INPUTS: Readonly<Record<string, string>>;
export const CANONICAL_RUN: Readonly<{ extract: string; bundleCheck: string }>;
export const CANONICAL_TRIGGERS: Readonly<{ publish: unknown; check: unknown }>;
export function dockerBuildParity(publishSource: unknown, checkSource: unknown): string[];

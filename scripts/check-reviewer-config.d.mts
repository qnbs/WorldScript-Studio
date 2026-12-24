export function isForbiddenDynamicKey(key: string): boolean;

export function hasValidPathInstructionShape(instruction: unknown): boolean;

export function hasValidReviewerRole(role: unknown): boolean;

export function hasExplicitAutoReview(reviews: unknown): boolean;

export function isRegularReviewerConfigFile(path: string): boolean;

export function normalizeReviewerId(id: unknown): string | undefined;

export function hasIncludedPathFilterTarget(
  pathFilters: string[],
  repositoryFiles: string[],
): boolean;

export function isCanonicalReviewerConfigPath(path: string, reviewerId: string): boolean;

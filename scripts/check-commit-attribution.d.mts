export interface AttributionPattern {
  name: string;
  regex: RegExp;
}

export const FORBIDDEN_ATTRIBUTION_PATTERNS: AttributionPattern[];

export interface AttributionCheckResult {
  ok: boolean;
  matches: string[];
}

export function checkAttributionText(text: string | undefined | null): AttributionCheckResult;

export const FORBIDDEN_CLOSING_PATTERNS: AttributionPattern[];

/** Attribution plus GitHub issue-closing keywords: what a commit message or PR text must not contain. */
export function checkCommitText(text: string | undefined | null): AttributionCheckResult;

export const POLICY_HINT: string;

export function main(): void;

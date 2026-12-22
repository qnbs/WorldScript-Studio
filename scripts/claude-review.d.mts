export type Finding = {
  path: string;
  line: number;
  severity: string;
  title: string;
  body: string;
};
export type Review = { summary: string; findings: Finding[] };
type Outcome =
  | { state: 'COMPLETED'; review: Review }
  | {
      state:
        | 'PROVIDER_QUOTA'
        | 'PROVIDER_RATE_LIMIT'
        | 'PROVIDER_BILLING_BLOCKED'
        | 'PROVIDER_UNAVAILABLE'
        | 'TRANSIENT'
        | 'REJECTED';
      review?: undefined;
    };
export type Result = Outcome & {
  pr: number;
  head: string;
  limits: string[];
};
export const WORKFLOW_PATH: string;
export const MAX_FINDINGS: number;
export function sanitize(text: unknown, max: number): string;
export function isSafePath(path: unknown): boolean;
export function parseReview(value: unknown): Review;
export function classifyFailure(text: string): string;
export function readExecution(raw: string, outcome: string): Outcome;
export function commentableLines(patch: string | undefined): Set<number>;
export function receiptMarker(runId: number): string;
export function buildReview(options: {
  result: Extract<Result, { state: 'COMPLETED' }>;
  files: { filename: string; patch?: string }[];
  runId: number;
  inline?: boolean;
}): {
  commit_id: string;
  event: string;
  body: string;
  comments: { path: string; line: number; side: string; body: string }[];
};
export function postingBlockers(options: {
  run: {
    id: number;
    path: string;
    event: string;
    head_branch: string;
    head_repository: { full_name: string };
    conclusion: string;
  };
  result: Result;
  pull: { state: string; head: { sha: string } };
  pr: number;
  repo: string;
  reviews: { body: string | null }[];
}): string[];
export function parseRawEntries(
  raw: string,
): { mode: string; blob: string; status: string; path: string }[];
export function prepare(env: Record<string, string | undefined>): Promise<void>;

export type Finding = {
  path: string;
  line: number;
  severity: string;
  title: string;
  body: string;
};
export type Review = { summary: string; findings: Finding[] };
export type Result = {
  state: string;
  pr: number;
  head: string;
  limits: string[];
  review: Review;
};
export const WORKFLOW_PATH: string;
export const MAX_FINDINGS: number;
export function sanitize(text: unknown, max: number): string;
export function isSafePath(path: unknown): boolean;
export function parseReview(value: unknown): Review;
export function classifyFailure(text: string): string;
export function readExecution(raw: string, outcome: string): { state: string; review?: Review };
export function commentableLines(patch: string | undefined): Set<number>;
export function receiptMarker(runId: number): string;
export function buildReview(options: {
  result: Result;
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

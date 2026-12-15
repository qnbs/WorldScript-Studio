export type TranslationErrorKind =
  | 'rate-limit'
  | 'transient'
  | 'quota'
  | 'auth'
  | 'budget'
  | 'throttled'
  | 'conflict'
  | 'endpoint'
  | 'malformed'
  | 'request';
export class TranslationError extends Error {
  constructor(
    kind: TranslationErrorKind,
    message: string,
    options?: { retryAfterMs?: number; retryable?: boolean },
  );
  kind: TranslationErrorKind;
  retryable: boolean;
  retryAfterMs?: number;
}
export interface Translator {
  translateBatch(texts: string[], targetLang: string): Promise<string[]>;
}
export interface CheckpointEntry {
  source: string;
  origin: 'mt' | 'glossary' | 'memory' | 'curated';
  value?: string;
  prev?: string;
}
export interface Checkpoint {
  entries: Record<string, CheckpointEntry>;
  legacy: Set<string>;
}
export interface Budget {
  limit: number;
  used: number;
  canSpend(chars: number): boolean;
  spend(chars: number): void;
}
export interface RetryOptions {
  retries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}
export interface ModuleReport {
  translated: number;
  glossary: number;
  memory: number;
  kept: number;
  adopted: number;
  stale: string[];
  failed: Array<{ key: string; reason: string }>;
  chars: number;
  pendingChars: number;
  notAttempted?: number;
  stopped: 'quota' | 'auth' | 'budget' | 'throttled' | 'conflict' | 'endpoint' | null;
}
interface TranslateModuleBase {
  en: Record<string, unknown>;
  existing: Record<string, unknown>;
  checkpoint: Checkpoint;
  budget: Budget;
  memory: Map<string, string>;
  lang: string;
  glossary?: Record<string, string>;
  measure?: (text: string) => number;
  /** Awaited before every attempt, before the budget is charged. */
  pace?: () => Promise<void>;
  batch?: { maxItems?: number; maxChars?: number };
  retry?: RetryOptions;
  persist(
    values: Record<string, unknown>,
    entries: Record<string, CheckpointEntry>,
  ): CommittedState | undefined;
}
/** A translator is required unless the run is a dry run. */
export type TranslateModuleOptions = TranslateModuleBase &
  ({ dryRun: true; translator?: Translator | null } | { dryRun?: false; translator: Translator });
export const FATAL_KINDS: Set<string>;
export function sourceFingerprint(text: string): string;
export function valueFingerprint(value: unknown): string;
export interface CommittedState {
  values: Record<string, unknown>;
  entries: Record<string, CheckpointEntry>;
}
export function persistPair(
  paths: { localePath: string; checkpointPath: string },
  values: Record<string, unknown>,
  entries: Record<string, CheckpointEntry>,
  baseline?: Record<string, unknown>,
): CommittedState;
export function placeholderSignature(text: string): string;
export function normalizeResult(source: string, translated: unknown): unknown;
export function rejectionReason(source: string, translated: unknown): string | null;
export function readCheckpoint(path: string): Checkpoint;
export function writeJsonAtomic(path: string, value: unknown): void;
export function inLocaleOrder<T>(
  en: Record<string, unknown>,
  existing: Record<string, unknown> | undefined,
  values: Record<string, T>,
): Record<string, T>;
export function planModule(input: {
  en: Record<string, unknown>;
  existing: Record<string, unknown>;
  checkpoint: Checkpoint;
}): { translate: string[]; keep: string[]; stale: string[]; adopted: string[] };
export function batchTexts<T extends { text: string }>(
  items: T[],
  limits?: { maxItems?: number; maxChars?: number },
  measure?: (text: string) => number,
): T[][];
export function translateWithRetry(
  translator: Translator,
  texts: string[],
  lang: string,
  options?: RetryOptions,
): Promise<string[]>;
export function createBudget(limit: number, onSpend?: (chars: number) => void): Budget;
export function translateModule(options: TranslateModuleOptions): Promise<ModuleReport>;

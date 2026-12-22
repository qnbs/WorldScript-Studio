// QNBS-v3: Low-level hook that exposes DuckDB query/exec/isReady to React components.
//          Components should prefer useAnalytics (high-level) over this hook directly.

import { useCallback, useEffect, useRef } from 'react';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { analyticsActions, selectDuckDbStatus } from '../features/analytics/analyticsSlice';
import { selectEnableDuckDbAnalytics } from '../features/featureFlags/featureFlagsSlice';
import { duckdbClient } from '../services/duckdb/duckdbClient';
import {
  DUCKDB_DDL,
  DUCKDB_MIGRATION_V2_DDL,
  DUCKDB_MIGRATION_V3_DDL,
} from '../services/duckdb/duckdbSchema';
import { logger } from '../services/logger';

const MAX_INIT_ATTEMPTS = 3;
const INIT_TIMEOUT_MS = 30_000;

/** Race a promise against a timeout; the timer ends with the race or when the signal fires. */
async function withTimeout<T>(
  p: Promise<T>,
  ms: number,
  msg: string,
  signal: AbortSignal,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const clear = () => clearTimeout(timer);
  signal.addEventListener('abort', clear, { once: true });
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(msg)), ms);
      }),
    ]);
  } finally {
    clear();
    signal.removeEventListener('abort', clear);
  }
}

async function sleepBackoff(attempt: number, signal: AbortSignal): Promise<void> {
  const backoffMs = 1000 * 2 ** (attempt - 1);
  await new Promise<void>((resolve) => {
    const t = setTimeout(resolve, backoffMs);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        resolve();
      },
      { once: true },
    );
  });
}

async function bootstrapDuckDbSchema(signal: AbortSignal): Promise<void> {
  const initRes = await withTimeout(
    duckdbClient.init(signal),
    INIT_TIMEOUT_MS,
    `DuckDB init timed out after ${INIT_TIMEOUT_MS / 1000}s`,
    signal,
  );
  if (!initRes.ok) throw new Error(initRes.error ?? 'DuckDB init failed');

  const ddlRes = await duckdbClient.exec(DUCKDB_DDL, undefined, signal);
  if (!ddlRes.ok) throw new Error(ddlRes.error ?? 'DuckDB schema DDL failed');

  const v2Res = await duckdbClient.exec(DUCKDB_MIGRATION_V2_DDL, undefined, signal);
  if (!v2Res.ok) throw new Error(v2Res.error ?? 'DuckDB v2 migration DDL failed');

  const v3Res = await duckdbClient.exec(DUCKDB_MIGRATION_V3_DDL, undefined, signal);
  if (!v3Res.ok) throw new Error(v3Res.error ?? 'DuckDB v3 migration DDL failed');
}

export function useDuckDb() {
  const dispatch = useAppDispatch();
  const isEnabled = useAppSelector(selectEnableDuckDbAnalytics);
  const status = useAppSelector(selectDuckDbStatus);

  /** The start this hook instance runs; null once it has finished or was given up. */
  const startRef = useRef<AbortController | null>(null);

  // QNBS-v3 (#1438): no cleanup here. This effect changes the status it depends on, so its cleanup would abort the start it has just begun.
  useEffect(() => {
    if (!isEnabled || status !== 'idle' || startRef.current) return;

    const controller = new AbortController();
    startRef.current = controller;
    const { signal } = controller;

    dispatch(analyticsActions.setDuckDbStatus('initializing'));

    // QNBS-v3: Relay OPFS fallback to Redux so Settings can show an in-memory badge.
    duckdbClient.setOpfsFallbackHandler((reason) => {
      if (!signal.aborted) {
        dispatch(analyticsActions.setDuckDbPersistenceMode('memory'));
        logger.warn('DuckDB OPFS unavailable — analytics will not persist across reloads:', reason);
      }
    });

    void (async () => {
      for (let attempt = 1; attempt <= MAX_INIT_ATTEMPTS; attempt++) {
        if (signal.aborted) return;
        try {
          await bootstrapDuckDbSchema(signal);
          if (signal.aborted) return;
          startRef.current = null;
          dispatch(analyticsActions.setDuckDbStatus('ready'));
          return;
        } catch (err) {
          if (signal.aborted) return;
          logger.warn(`DuckDB init attempt ${attempt}/${MAX_INIT_ATTEMPTS} failed:`, err);
          if (attempt < MAX_INIT_ATTEMPTS) {
            await sleepBackoff(attempt, signal);
          } else {
            startRef.current = null;
            dispatch(
              analyticsActions.setDuckDbError(
                err instanceof Error ? err.message : 'DuckDB init failed after all retries',
              ),
            );
            dispatch(analyticsActions.setDuckDbStatus('unavailable'));
          }
        }
      }
    })();
  }, [isEnabled, status, dispatch]);

  // The storage mode belongs to the whole app, so its report outlives the view that started DuckDB and ends when the feature is turned off.
  useEffect(() => {
    if (!isEnabled) duckdbClient.setOpfsFallbackHandler(null);
  }, [isEnabled]);

  // Ends the start only when the hook unmounts or the feature is turned off, and gives the status back for the next start.
  useEffect(() => {
    if (!isEnabled) return;
    return () => {
      const start = startRef.current;
      if (!start) return;
      startRef.current = null;
      duckdbClient.setOpfsFallbackHandler(null);
      start.abort();
      dispatch(analyticsActions.setDuckDbStatus('idle'));
    };
  }, [isEnabled, dispatch]);

  const isReady = status === 'ready';

  const queryAsync = useCallback(
    async (sql: string, signal?: AbortSignal): Promise<Record<string, unknown>[]> => {
      if (!isReady) return [];
      const res = await duckdbClient.query(sql, undefined, signal);
      return res.ok ? (res.rows ?? []) : [];
    },
    [isReady],
  );

  const execAsync = useCallback(
    async (sql: string, signal?: AbortSignal): Promise<boolean> => {
      if (!isReady) return false;
      const res = await duckdbClient.exec(sql, undefined, signal);
      return res.ok;
    },
    [isReady],
  );

  return { isReady, queryAsync, execAsync, status };
}

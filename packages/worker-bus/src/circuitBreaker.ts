// QNBS-v3: Per-task-type circuit breaker. Prevents cascading failures under load.

import {
  CIRCUIT_BREAKER_RECOVERY_MS,
  CIRCUIT_BREAKER_THRESHOLD,
  CIRCUIT_BREAKER_WINDOW_MS,
} from './constants';
import type { CircuitBreakerState } from './types';

interface FailureRecord {
  readonly ts: number;
}

export interface ExecutionAdmission {
  readonly allowed: boolean;
  /** Set when the request is the half-open test request. */
  readonly probe: number | null;
}

export class CircuitBreaker {
  private state: CircuitBreakerState = 'closed';
  private failures: FailureRecord[] = [];
  private lastFailureAt = 0;
  /** The one test request of the current recovery; null when its slot is free. */
  private halfOpenProbe: number | null = null;
  private probeCount = 0;

  constructor(
    private readonly threshold = CIRCUIT_BREAKER_THRESHOLD,
    private readonly windowMs = CIRCUIT_BREAKER_WINDOW_MS,
    private readonly recoveryMs = CIRCUIT_BREAKER_RECOVERY_MS,
  ) {}

  getState(): CircuitBreakerState {
    if (this.state === 'open') {
      if (Date.now() - this.lastFailureAt >= this.recoveryMs) {
        this.state = 'half-open';
        this.halfOpenProbe = null;
      }
    }
    return this.state;
  }

  canExecute(): boolean {
    return this.tryAcquireExecution().allowed;
  }

  // QNBS-v3 (#721): names the half-open probe it admits, so a caller can give exactly that slot back if the probe is cancelled or backpressured before it runs.
  tryAcquireExecution(): ExecutionAdmission {
    const s = this.getState();
    if (s === 'closed') return { allowed: true, probe: null };
    // half-open: allow exactly one test request
    if (s === 'open' || this.halfOpenProbe !== null) return { allowed: false, probe: null };
    this.halfOpenProbe = ++this.probeCount;
    return { allowed: true, probe: this.halfOpenProbe };
  }

  /** Frees the slot only if this probe still holds it; after a new recovery it can belong to a later probe. */
  releaseHalfOpenProbe(probe: number): void {
    if (this.halfOpenProbe === probe) this.halfOpenProbe = null;
  }

  recordSuccess(): void {
    this.failures = [];
    if (this.state === 'half-open') {
      this.state = 'closed';
      this.halfOpenProbe = null;
    }
  }

  recordFailure(): void {
    const now = Date.now();
    this.lastFailureAt = now;
    this.failures.push({ ts: now });
    // prune old failures outside window
    const cutoff = now - this.windowMs;
    this.failures = this.failures.filter((f) => f.ts > cutoff);

    if (this.failures.length >= this.threshold) {
      this.state = 'open';
      this.halfOpenProbe = null;
    } else if (this.state === 'half-open') {
      // test request failed → back to open immediately
      this.state = 'open';
      this.halfOpenProbe = null;
    }
  }
}

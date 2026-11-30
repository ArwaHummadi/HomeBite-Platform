// Fixed-window request counter used by the rate limits. Pure: the caller passes the
// time, so the rules are covered by unit tests. The counters live in the memory of the web
// process (there is one web instance; a restart simply starts the windows again).

export type RateDecision = { ok: true } | { ok: false; retryMs: number };

interface Bucket {
  count: number;
  resetAt: number;
}

export class RateWindow {
  private buckets = new Map<string, Bucket>();

  constructor(private readonly maxKeys = 50_000) {}

  private bucket(key: string, windowMs: number, now: number): Bucket {
    let b = this.buckets.get(key);
    if (!b || b.resetAt <= now) {
      b = { count: 0, resetAt: now + windowMs };
      this.buckets.set(key, b);
      if (this.buckets.size > this.maxKeys) this.prune(now);
    }
    return b;
  }

  /** Tells whether one more request is allowed, without counting it. */
  check(key: string, limit: number, windowMs: number, now: number): RateDecision {
    const b = this.buckets.get(key);
    if (!b || b.resetAt <= now || b.count < limit) return { ok: true };
    return { ok: false, retryMs: b.resetAt - now };
  }

  /** Counts one request (for example a failed login) in the current window. */
  hit(key: string, windowMs: number, now: number): void {
    this.bucket(key, windowMs, now).count += 1;
  }

  /** check + hit in one step: counts the request only when it is allowed. */
  take(key: string, limit: number, windowMs: number, now: number): RateDecision {
    const b = this.bucket(key, windowMs, now);
    if (b.count >= limit) return { ok: false, retryMs: b.resetAt - now };
    b.count += 1;
    return { ok: true };
  }

  /** Forgets every counter (used by tests and later by the Test Lab). */
  clear(): void {
    this.buckets.clear();
  }

  private prune(now: number): void {
    for (const [k, b] of this.buckets) if (b.resetAt <= now) this.buckets.delete(k);
  }
}

/** Whole minutes to show in "try again in {minutes} minutes" (at least 1). */
export function retryMinutes(retryMs: number): number {
  return Math.max(1, Math.ceil(retryMs / 60_000));
}

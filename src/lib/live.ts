// Pure parts of the live updates, kept apart from the browser code in
// src/components/LiveClient.tsx so they can be unit-tested: which subscriber an event belongs to,
// and the scheduler that turns a burst of events into one page refresh.

export interface LiveEventLike {
  type: string;
  rooms?: string[];
}

/** Event types that never re-render the page: they are handled in place (e.g. a driver GPS point). */
export const IN_PLACE_TYPES = ["location"];

/** Wait after the first event of a burst, so the events of one change give one refresh. */
export const REFRESH_BURST_MS = 250;
/** Shortest time between two refreshes of the page. */
export const REFRESH_MIN_GAP_MS = 1000;

/** True when the event is of a wanted type (no types = all) and in a wanted room (no rooms = all). */
export function eventMatches(e: LiveEventLike, types: string[], rooms: string[]): boolean {
  if (types.length && !types.includes(e.type)) return false;
  if (!rooms.length) return true;
  return (e.rooms ?? []).some((r) => rooms.includes(r));
}

/**
 * Types that refresh the page for a subscriber: the given list, or by default every subscribed type
 * except the in-place ones. `null` means "every type except the in-place ones".
 */
export function refreshTypesFor(types: string[], explicit?: string[]): string[] | null {
  if (explicit) return explicit;
  if (!types.length) return null;
  return types.filter((t) => !IN_PLACE_TYPES.includes(t));
}

export function wantsRefresh(type: string, refreshTypes: string[] | null): boolean {
  return refreshTypes === null ? !IN_PLACE_TYPES.includes(type) : refreshTypes.includes(type);
}

export interface SchedulerDeps {
  now: () => number;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
  isHidden: () => boolean;
}

/**
 * Coalesces refresh requests: one refresh per burst, at least REFRESH_MIN_GAP_MS apart, none while
 * the tab is hidden (one catch-up refresh when it is shown again). `cancel()` drops everything.
 */
export function createRefreshScheduler(deps: SchedulerDeps) {
  let timer: unknown = null;
  let latest: (() => void) | null = null;
  let lastRun = Number.NEGATIVE_INFINITY;
  let missedWhileHidden = false;

  const run = () => {
    timer = null;
    const fn = latest;
    latest = null;
    if (!fn) return;
    if (deps.isHidden()) {
      latest = fn;
      missedWhileHidden = true;
      return;
    }
    lastRun = deps.now();
    fn();
  };

  return {
    request(fn: () => void) {
      latest = fn;
      if (deps.isHidden()) {
        missedWhileHidden = true;
        return;
      }
      if (timer !== null) return;
      const wait = Math.max(REFRESH_BURST_MS, lastRun + REFRESH_MIN_GAP_MS - deps.now());
      timer = deps.setTimer(run, wait);
    },
    /** Call when the tab becomes visible: runs the refresh that was held back, if any. */
    visible() {
      if (!missedWhileHidden) return;
      missedWhileHidden = false;
      if (latest && timer === null) timer = deps.setTimer(run, REFRESH_BURST_MS);
    },
    cancel() {
      if (timer !== null) deps.clearTimer(timer);
      timer = null;
      latest = null;
      missedWhileHidden = false;
    },
    get scheduled() {
      return timer !== null;
    },
  };
}

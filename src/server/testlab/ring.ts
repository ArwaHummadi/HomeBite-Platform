// A small fixed-size list that keeps the newest entries (Test Lab timings and events). Pure, so it
// is unit-tested. Every pushed entry gets a growing sequence number, so a poller can ask only for
// what is new ("since").
export interface Stamped<T> {
  seq: number;
  item: T;
}

export class Ring<T> {
  private items: Stamped<T>[] = [];
  private next = 1;

  constructor(private readonly capacity: number) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new Error("Ring capacity must be a positive whole number");
  }

  push(item: T): number {
    const seq = this.next++;
    this.items.push({ seq, item });
    if (this.items.length > this.capacity) this.items.shift();
    return seq;
  }

  /** Newest first; `since` keeps only entries with a higher sequence number. */
  list(opts: { since?: number; limit?: number } = {}): Stamped<T>[] {
    const since = opts.since ?? 0;
    const out = this.items.filter((e) => e.seq > since).reverse();
    return opts.limit ? out.slice(0, opts.limit) : out;
  }

  /** The sequence number of the newest entry (0 when empty). */
  get last(): number {
    return this.next - 1;
  }

  clear(): void {
    this.items = [];
  }
}

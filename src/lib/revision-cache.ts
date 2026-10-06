/** One snapshot per server instance. Callers must check the live revision before reading.
 * Never cache sessions here; cached values must be treated as read-only.
 */
export class RevisionCache<T> {
  private entry?: { revision: number; value: T };
  private pending = new Map<number, Promise<T>>();
  constructor(private revisionOf: (value: T) => number) {}
  get populated() {
    return !!this.entry;
  }
  remember(value: T) {
    const revision = this.revisionOf(value);
    if (!this.entry || revision >= this.entry.revision) this.entry = { revision, value };
  }
  async read(revision: number, load: () => Promise<T>): Promise<T> {
    if (this.entry?.revision === revision) return this.entry.value;
    const existing = this.pending.get(revision);
    if (existing) return existing;
    const request = Promise.resolve()
      .then(load)
      .then((value) => {
        this.remember(value);
        return value;
      });
    this.pending.set(revision, request);
    try {
      return await request;
    } finally {
      if (this.pending.get(revision) === request) this.pending.delete(revision);
    }
  }
}

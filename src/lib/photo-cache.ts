/** Immutable image bytes only. Authentication must happen before reading this cache. */
export class PhotoCache {
  private entries = new Map<string, { content: Buffer; expires: number }>();
  private pending = new Map<string, Promise<Buffer>>();
  private bytes = 0;
  constructor(
    private maxBytes = 16 * 1024 * 1024,
    private maxEntries = 512,
    private ttl = 10 * 60 * 1000,
    private now = () => Date.now(),
  ) {}
  private remove(key: string) {
    const entry = this.entries.get(key);
    if (entry) this.bytes -= entry.content.length;
    this.entries.delete(key);
  }
  async read(key: string, load: () => Promise<Buffer>): Promise<Buffer> {
    const hit = this.entries.get(key);
    if (hit && hit.expires > this.now()) {
      this.entries.delete(key);
      this.entries.set(key, hit);
      return hit.content;
    }
    if (hit) this.remove(key);
    const pending = this.pending.get(key);
    if (pending) return pending;
    const request = Promise.resolve()
      .then(load)
      .then((content) => {
        if (content.length <= this.maxBytes) {
          this.entries.set(key, { content, expires: this.now() + this.ttl });
          this.bytes += content.length;
          while (this.bytes > this.maxBytes || this.entries.size > this.maxEntries)
            this.remove(this.entries.keys().next().value!);
        }
        return content;
      });
    this.pending.set(key, request);
    try {
      return await request;
    } finally {
      if (this.pending.get(key) === request) this.pending.delete(key);
    }
  }
}

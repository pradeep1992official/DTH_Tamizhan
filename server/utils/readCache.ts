export class ReadCache<T> {
  private values = new Map<string, { value: T; expires: number }>();
  private pending = new Map<string, Promise<T>>();
  private failures = new Map<string, { error: unknown; expires: number }>();
  private version = 0;
  constructor(private ttl = 60_000, private max = 200, private failureTtl = 0) {}
  clear() { this.version++; this.values.clear(); this.pending.clear(); this.failures.clear(); }
  async get(key: string, loader: () => Promise<T>, fresh = false): Promise<T> {
    if (fresh) return loader();
    const old = this.values.get(key);
    if (old && old.expires > Date.now()) return structuredClone(old.value);
    const failure = this.failures.get(key);
    if (failure && failure.expires > Date.now()) throw failure.error;
    this.failures.delete(key);
    if (this.pending.has(key)) return structuredClone(await this.pending.get(key)!);
    const version = this.version;
    const request = loader(); this.pending.set(key, request);
    try {
      const value = await request;
      if (version === this.version) {
        if (this.values.size >= this.max) this.values.delete(this.values.keys().next().value!);
        this.values.set(key, { value: structuredClone(value), expires: Date.now() + this.ttl });
      }
      return structuredClone(value);
    } catch (error) {
      if (this.failureTtl > 0 && version === this.version) {
        if (this.failures.size >= this.max) this.failures.delete(this.failures.keys().next().value!);
        this.failures.set(key, { error, expires: Date.now() + this.failureTtl });
      }
      throw error;
    } finally { if (this.pending.get(key) === request) this.pending.delete(key); }
  }
}

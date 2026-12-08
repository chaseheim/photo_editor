export interface LruCacheOptions<V> {
  /** Most entries kept. */
  readonly maxEntries: number
  /** Most total weight kept (for example bytes). Defaults to no limit. */
  readonly maxWeight?: number
  /** Weight of one value. Needed when `maxWeight` is set. */
  readonly weigh?: (value: V) => number
}

/**
 * A small least-recently-used cache. Used to keep each effect's last outputs
 * so toggling an effect, or moving a slider back, does not recompute it.
 *
 * It can be limited by count and by total weight (bytes). Pinned keys are
 * never evicted: the pipeline pins the layers the current picture is made
 * of, so a slider on one layer doesn't push the others out and force them to
 * be rendered again.
 */
export class LruCache<V> {
  private readonly entries = new Map<string, { value: V; weight: number }>()
  private readonly maxEntries: number
  private readonly maxWeight: number
  private readonly weigh: (value: V) => number
  private pinned: ReadonlySet<string> = new Set()
  private totalWeight = 0

  constructor(options: number | LruCacheOptions<V>) {
    const o = typeof options === 'number' ? { maxEntries: options } : options
    if (!Number.isInteger(o.maxEntries) || o.maxEntries < 1) throw new RangeError('maxEntries must be at least 1')
    this.maxEntries = o.maxEntries
    this.maxWeight = o.maxWeight ?? Infinity
    this.weigh = o.weigh ?? (() => 0)
  }

  get size(): number {
    return this.entries.size
  }

  /** Total weight of everything held. */
  get weight(): number {
    return this.totalWeight
  }

  get(key: string): V | undefined {
    const entry = this.entries.get(key)
    if (entry !== undefined) {
      // Re-insert to mark as most recently used.
      this.entries.delete(key)
      this.entries.set(key, entry)
    }
    return entry?.value
  }

  set(key: string, value: V): void {
    this.remove(key)
    const weight = this.weigh(value)
    this.entries.set(key, { value, weight })
    this.totalWeight += weight
    this.evict()
  }

  /** Keep these keys no matter what, replacing the previous pinned set. */
  pin(keys: Iterable<string>): void {
    this.pinned = new Set(keys)
    this.evict()
  }

  clear(): void {
    this.entries.clear()
    this.totalWeight = 0
  }

  private remove(key: string): void {
    const entry = this.entries.get(key)
    if (entry === undefined) return
    this.entries.delete(key)
    this.totalWeight -= entry.weight
  }

  /** Drop the oldest unpinned entries until both limits are met, or only pinned ones are left. */
  private evict(): void {
    for (const key of [...this.entries.keys()]) {
      if (this.entries.size <= this.maxEntries && this.totalWeight <= this.maxWeight) return
      if (!this.pinned.has(key)) this.remove(key)
    }
  }
}

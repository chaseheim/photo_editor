import { describe, expect, it } from 'vitest'
import { LruCache } from './cache'

describe('LruCache', () => {
  it('evicts the least recently used entry', () => {
    const cache = new LruCache<number>(2)
    cache.set('a', 1)
    cache.set('b', 2)
    cache.get('a') // a is now most recent
    cache.set('c', 3)
    expect(cache.get('b')).toBeUndefined()
    expect(cache.get('a')).toBe(1)
    expect(cache.get('c')).toBe(3)
    expect(cache.size).toBe(2)
  })
  it('clears and validates its size', () => {
    const cache = new LruCache<number>(1)
    cache.set('a', 1)
    cache.clear()
    expect(cache.size).toBe(0)
    expect(() => new LruCache(0)).toThrow(RangeError)
  })

  it('limits total weight, dropping the oldest first', () => {
    const cache = new LruCache<number>({ maxEntries: 10, maxWeight: 10, weigh: (v) => v })
    cache.set('a', 4)
    cache.set('b', 4)
    cache.set('c', 4)
    expect(cache.get('a')).toBeUndefined()
    expect(cache.weight).toBe(8)
    cache.set('b', 1) // replacing a key replaces its weight
    expect(cache.weight).toBe(5)
  })
  it('never evicts pinned keys, even over the limit', () => {
    const cache = new LruCache<number>({ maxEntries: 10, maxWeight: 10, weigh: (v) => v })
    cache.pin(['a', 'b'])
    cache.set('a', 6)
    cache.set('b', 6)
    cache.set('c', 1)
    expect(cache.get('a')).toBe(6)
    expect(cache.get('b')).toBe(6)
    expect(cache.get('c')).toBeUndefined()
    // Unpinning lets the limit apply again.
    cache.pin(['b'])
    expect(cache.get('a')).toBeUndefined()
    expect(cache.weight).toBe(6)
  })
})

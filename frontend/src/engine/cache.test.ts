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
})

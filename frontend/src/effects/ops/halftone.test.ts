import { describe, expect, it } from 'vitest'
import { type DotShape, hashNoise, radiusFor, radiusLut, rgbToCmyk, spot } from './halftone'

const SHAPES: DotShape[] = ['circle', 'ellipse', 'line', 'square']

/** Fraction of a cell inked at a given coverage, measured on a fine grid. */
function inkedArea(shape: DotShape, coverage: number): number {
  const r = radiusFor(radiusLut(shape), coverage)
  const n = 200
  let inked = 0
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) if (spot(shape, (i + 0.5) / n - 0.5, (j + 0.5) / n - 0.5) < r) inked++
  }
  return inked / (n * n)
}

describe('radiusLut', () => {
  it.each(SHAPES)('%s dots ink the requested share of the cell', (shape) => {
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) expect(inkedArea(shape, t)).toBeCloseTo(t, 1)
    expect(inkedArea(shape, 0)).toBe(0)
    expect(inkedArea(shape, 1)).toBe(1)
  })

  it('is cached per shape', () => {
    expect(radiusLut('circle')).toBe(radiusLut('circle'))
  })
})

describe('rgbToCmyk', () => {
  it('splits primaries and neutrals', () => {
    expect(rgbToCmyk(1, 1, 1)).toEqual([0, 0, 0, 0])
    expect(rgbToCmyk(0, 0, 0)).toEqual([0, 0, 0, 1])
    expect(rgbToCmyk(0, 1, 1)).toEqual([1, 0, 0, 0])
    const [c, m, y, k] = rgbToCmyk(0.5, 0.5, 0.5)
    expect([c, m, y]).toEqual([0, 0, 0])
    expect(k).toBeCloseTo(0.5)
  })
})

describe('hashNoise', () => {
  it('is repeatable, varies with position and seed, and stays in [0, 1)', () => {
    expect(hashNoise(3, 4, 1)).toBe(hashNoise(3, 4, 1))
    expect(hashNoise(3, 4, 1)).not.toBe(hashNoise(4, 3, 1))
    expect(hashNoise(3, 4, 1)).not.toBe(hashNoise(3, 4, 2))
    let sum = 0
    for (let i = 0; i < 10000; i++) {
      const v = hashNoise(i % 100, Math.floor(i / 100), 7)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
      sum += v
    }
    expect(sum / 10000).toBeCloseTo(0.5, 1)
  })
})

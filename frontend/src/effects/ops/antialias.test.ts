import { describe, expect, it } from 'vitest'
import { antialiasMask, erf, gaussianKernel } from './antialias'

/** Hard 1px line from (x0, y0) to (x1, y1), drawn like a pixel-grid edge. */
function lineMask(width: number, height: number, x0: number, y0: number, x1: number, y1: number): Float32Array {
  const m = new Float32Array(width * height)
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / steps)
    const y = Math.round(y0 + ((y1 - y0) * i) / steps)
    m[y * width + x] = 1
  }
  return m
}

const max = (a: Float32Array) => a.reduce((m, v) => Math.max(m, v), 0)

describe('erf', () => {
  it('matches known values', () => {
    expect(erf(0)).toBeCloseTo(0, 6)
    expect(erf(0.5)).toBeCloseTo(0.5205, 4)
    expect(erf(1)).toBeCloseTo(0.8427, 4)
    expect(erf(-1)).toBeCloseTo(-0.8427, 4)
    expect(erf(5)).toBeCloseTo(1, 6)
  })
})

describe('gaussianKernel', () => {
  it('is symmetric, sums to 1 and peaks in the middle', () => {
    for (const sigma of [0.35, 0.6, 0.85, 2]) {
      const k = gaussianKernel(sigma)
      const r = (k.length - 1) / 2
      expect(k.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 6)
      for (let i = 0; i < r; i++) {
        expect(k[i]).toBeCloseTo(k[k.length - 1 - i], 6)
        expect(k[i]).toBeLessThan(k[i + 1])
      }
    }
  })
})

describe('antialiasMask', () => {
  it('returns the mask untouched at amount 0', () => {
    const m = lineMask(10, 10, 0, 0, 9, 4)
    expect(antialiasMask(m, 10, 10, 0)).toBe(m)
  })

  it('does not modify its input', () => {
    const m = lineMask(10, 10, 0, 0, 9, 4)
    const copy = new Float32Array(m)
    antialiasMask(m, 10, 10, 1)
    expect(m).toEqual(copy)
  })

  it('keeps empty and full masks as they are', () => {
    expect(max(antialiasMask(new Float32Array(25), 5, 5, 1))).toBe(0)
    const full = antialiasMask(new Float32Array(25).fill(1), 5, 5, 1)
    for (const v of full) expect(v).toBeCloseTo(1, 5)
  })

  it('keeps thin lines at full strength at every angle', () => {
    const size = 40
    for (const [x1, y1] of [
      [39, 20], // horizontal
      [39, 39], // 45 degrees
      [39, 28], // shallow
    ]) {
      const m = lineMask(size, size, 0, 20 - (y1 - 20), x1, y1)
      const out = antialiasMask(m, size, size, 0.5)
      // Away from the ends, the brightest pixel across the line stays near 1.
      for (let x = 10; x < 30; x++) {
        let colMax = 0
        for (let y = 0; y < size; y++) colMax = Math.max(colMax, out[y * size + x])
        expect(colMax).toBeGreaterThan(0.9)
      }
    }
  })

  it('adds soft in-between values beside a diagonal staircase', () => {
    const size = 30
    const m = lineMask(size, size, 0, 5, 29, 15)
    const out = antialiasMask(m, size, size, 0.5)
    const soft = out.filter((v) => v > 0.05 && v < 0.95).length
    expect(soft).toBeGreaterThan(size)
    // Smoothing stays close to the line: nothing lit more than 3 px away.
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const lineY = 5 + (10 * x) / 29
        if (Math.abs(y - lineY) > 3) expect(out[y * size + x]).toBeLessThan(0.01)
      }
    }
  })

  it('smooths more as the amount rises', () => {
    const size = 30
    const m = lineMask(size, size, 0, 5, 29, 15)
    const softCount = (a: number) => antialiasMask(m, size, size, a).filter((v) => v > 0.05 && v < 0.95).length
    expect(softCount(1)).toBeGreaterThan(softCount(0.1))
  })
})

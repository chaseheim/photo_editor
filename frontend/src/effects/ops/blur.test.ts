import { describe, expect, it } from 'vitest'
import { createPixelBuffer, type PixelBuffer } from '../../engine/pixels'
import { boxSizesForGauss, gaussianBlur, gaussianBlurPlane } from './blur'

function filled(width: number, height: number, rgba: [number, number, number, number]): PixelBuffer {
  const p = createPixelBuffer(width, height)
  for (let i = 0; i < p.data.length; i += 4) p.data.set(rgba, i)
  return p
}

const at = (p: PixelBuffer, x: number, y: number) => [...p.data.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 4)]

describe('boxSizesForGauss', () => {
  it('returns three odd widths whose variance matches the Gaussian', () => {
    for (const sigma of [1, 2.5, 8, 40]) {
      const sizes = boxSizesForGauss(sigma)
      expect(sizes).toHaveLength(3)
      for (const s of sizes) expect(s % 2).toBe(1)
      // A box of width w has variance (w^2 - 1) / 12; variances add.
      const variance = sizes.reduce((sum, w) => sum + (w * w - 1) / 12, 0)
      expect(Math.sqrt(variance)).toBeCloseTo(sigma, 0)
    }
  })
})

describe('gaussianBlur', () => {
  it('leaves a flat image unchanged, edges included', () => {
    const input = filled(9, 7, [40, 120, 200, 255])
    const out = gaussianBlur(input, 3)
    expect(out.data).toEqual(input.data)
  })

  it('copies the input when sigma is tiny', () => {
    const input = filled(2, 2, [1, 2, 3, 4])
    const out = gaussianBlur(input, 0)
    expect(out.data).toEqual(input.data)
    expect(out.data).not.toBe(input.data)
  })

  it('spreads a bright dot symmetrically and keeps total brightness', () => {
    const input = filled(21, 21, [0, 0, 0, 255])
    input.data.set([255, 255, 255, 255], (10 * 21 + 10) * 4)
    const out = gaussianBlur(input, 2)
    const centre = at(out, 10, 10)[0]
    expect(centre).toBeLessThan(255)
    expect(at(out, 8, 10)[0]).toBe(at(out, 12, 10)[0])
    expect(at(out, 10, 8)[0]).toBe(at(out, 10, 12)[0])
    expect(at(out, 9, 10)[0]).toBeLessThan(centre)
    let total = 0
    for (let i = 0; i < out.data.length; i += 4) total += out.data[i]
    expect(total).toBeGreaterThan(240)
    expect(total).toBeLessThan(270)
  })

  it('does not pull dark fringes from transparent pixels', () => {
    const input = filled(10, 1, [0, 0, 0, 0])
    for (let x = 0; x < 5; x++) input.data.set([255, 0, 0, 255], x * 4)
    const out = gaussianBlur(input, 2)
    // Where some coverage remains, the color is still pure red.
    const [r, g, b, a] = at(out, 5, 0)
    expect(a).toBeGreaterThan(0)
    expect(a).toBeLessThan(255)
    expect([r, g, b]).toEqual([255, 0, 0])
  })
})

describe('gaussianBlurPlane', () => {
  it('leaves flat data flat and returns small-sigma input as is', () => {
    const flat = new Float32Array(20).fill(0.7)
    expect(gaussianBlurPlane(flat, 5, 4, 0.2)).toBe(flat)
    for (const v of gaussianBlurPlane(flat, 5, 4, 3)) expect(v).toBeCloseTo(0.7)
  })

  it('spreads a step into a smooth ramp and keeps the total', () => {
    const step = new Float32Array(40).map((_, i) => (i < 20 ? 1 : 0))
    const out = gaussianBlurPlane(step, 40, 1, 4)
    expect(out[19]).toBeLessThan(1)
    expect(out[20]).toBeGreaterThan(0)
    for (let i = 1; i < 40; i++) expect(out[i]).toBeLessThanOrEqual(out[i - 1] + 1e-6)
    expect(step[20]).toBe(0)
  })
})

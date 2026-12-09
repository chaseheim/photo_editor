import { describe, expect, it } from 'vitest'
import { createPixelBuffer } from '../../engine/pixels'
import { gaussianBlur } from './blur'
import { boxRadiusForSigma, variableGaussianBlur } from './variableBlur'

function stripes(width: number, height: number) {
  const img = createPixelBuffer(width, height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const v = (x + y) % 6 < 3 ? 255 : 0
      img.data.set([v, 255 - v, 128, 255], i)
    }
  }
  return img
}

describe('boxRadiusForSigma', () => {
  it('is 0 for no blur and grows with sigma', () => {
    expect(boxRadiusForSigma(0)).toBe(0)
    expect(boxRadiusForSigma(2)).toBeGreaterThan(boxRadiusForSigma(1))
  })
  it('gives three boxes with the requested variance', () => {
    const sigma = 5
    const w = 2 * boxRadiusForSigma(sigma) + 1
    expect((3 * (w * w - 1)) / 12).toBeCloseTo(sigma * sigma)
  })
})

describe('variableGaussianBlur', () => {
  it('returns an unchanged copy when every sigma is 0', () => {
    const img = stripes(8, 6)
    const out = variableGaussianBlur(img, new Float32Array(48))
    expect(out.data).toEqual(img.data)
    expect(out).not.toBe(img)
  })

  it('keeps flat colors flat', () => {
    const img = createPixelBuffer(10, 7)
    for (let i = 0; i < img.data.length; i += 4) img.data.set([40, 120, 200, 255], i)
    const out = variableGaussianBlur(img, new Float32Array(70).fill(3))
    for (let i = 0; i < out.data.length; i += 4) {
      expect(Math.abs(out.data[i] - 40)).toBeLessThanOrEqual(1)
      expect(Math.abs(out.data[i + 2] - 200)).toBeLessThanOrEqual(1)
    }
  })

  it('matches the regular Gaussian blur closely for a constant sigma', () => {
    const img = stripes(40, 30)
    const a = variableGaussianBlur(img, new Float32Array(1200).fill(4))
    const b = gaussianBlur(img, 4)
    let worst = 0
    for (let i = 0; i < a.data.length; i++) worst = Math.max(worst, Math.abs(a.data[i] - b.data[i]))
    expect(worst).toBeLessThanOrEqual(6)
  })

  it('leaves pixels with sigma 0 sharp and blurs the rest', () => {
    const w = 30
    const h = 10
    const img = stripes(w, h)
    const sigmas = new Float32Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 15; x < w; x++) sigmas[y * w + x] = 3
    const out = variableGaussianBlur(img, sigmas)
    const i = (5 * w + 2) * 4
    expect(out.data[i]).toBe(img.data[i])
    const j = (5 * w + 25) * 4
    expect(out.data[j]).toBeGreaterThan(20)
    expect(out.data[j]).toBeLessThan(235)
  })

  it('rejects a sigma map of the wrong size', () => {
    expect(() => variableGaussianBlur(createPixelBuffer(2, 2), new Float32Array(3))).toThrow(RangeError)
  })
})

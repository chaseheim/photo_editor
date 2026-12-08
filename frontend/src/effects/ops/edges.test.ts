import { describe, expect, it } from 'vitest'
import { createPixelBuffer } from '../../engine/pixels'
import { canny, dilate, dilateToWidth, luminance, normalizeMagnitude, sobel } from './edges'

/** Single-channel image: dark left half, bright right half. */
function step(width: number, height: number, split: number): Float32Array {
  const lum = new Float32Array(width * height)
  for (let y = 0; y < height; y++) for (let x = split; x < width; x++) lum[y * width + x] = 1
  return lum
}

describe('luminance', () => {
  it('weights channels and multiplies by alpha', () => {
    const p = createPixelBuffer(3, 1)
    p.data.set([255, 255, 255, 255, 255, 0, 0, 255, 255, 255, 255, 0])
    const lum = luminance(p)
    expect(lum[0]).toBeCloseTo(1)
    expect(lum[1]).toBeCloseTo(0.299)
    expect(lum[2]).toBe(0)
  })
})

describe('sobel', () => {
  it('reads 1 on a hard vertical step and 0 on flat areas', () => {
    const grad = sobel(step(8, 5, 4), 8, 5)
    expect(grad.magnitude[2 * 8 + 3]).toBeCloseTo(1)
    expect(grad.magnitude[2 * 8 + 4]).toBeCloseTo(1)
    expect(grad.magnitude[2 * 8 + 1]).toBe(0)
    expect(grad.gy[2 * 8 + 3]).toBe(0)
    // Borders repeat edge pixels, so a flat image has no border edges.
    expect(sobel(new Float32Array(16).fill(0.5), 4, 4).magnitude.every((m) => m === 0)).toBe(true)
  })
})

describe('canny', () => {
  it('thins a step edge to a one-pixel line', () => {
    const w = 10
    const h = 6
    const edges = canny(sobel(step(w, h, 5), w, h), w, h, 0.1, 0.3)
    for (let y = 1; y < h - 1; y++) {
      const row = [...edges.slice(y * w, y * w + w)]
      expect(row.reduce((a, b) => a + b, 0)).toBe(1)
    }
  })

  it('keeps weak edges only when connected to strong ones', () => {
    const w = 7
    const h = 7
    const mag = new Float32Array(w * h)
    const gx = new Float32Array(w * h).fill(1)
    const gy = new Float32Array(w * h)
    // A vertical ridge in column 3: strong at the top, weak below.
    for (let y = 1; y < h - 1; y++) mag[y * w + 3] = y === 1 ? 0.9 : 0.2
    // An isolated weak ridge in column 5.
    mag[3 * w + 5] = 0.2
    const edges = canny({ gx, gy, magnitude: mag }, w, h, 0.1, 0.5)
    for (let y = 1; y < h - 1; y++) expect(edges[y * w + 3]).toBe(1)
    expect(edges[3 * w + 5]).toBe(0)
  })
})

describe('dilate', () => {
  it('spreads a dot into a square of radius r', () => {
    const w = 9
    const v = new Float32Array(w * w)
    v[4 * w + 4] = 0.7
    const out = dilate(v, w, w, 2)
    let count = 0
    for (let y = 0; y < w; y++) {
      for (let x = 0; x < w; x++) {
        const inside = Math.abs(x - 4) <= 2 && Math.abs(y - 4) <= 2
        expect(out[y * w + x]).toBeCloseTo(inside ? 0.7 : 0)
        if (inside) count++
      }
    }
    expect(count).toBe(25)
  })

  it('handles dots at the borders', () => {
    const v = new Float32Array(5)
    v[0] = 1
    expect([...dilate(v, 5, 1, 1)]).toEqual([1, 1, 0, 0, 0])
  })

  it('returns the input when r is below 1', () => {
    const v = new Float32Array(4)
    expect(dilate(v, 2, 2, 0)).toBe(v)
  })
})

describe('dilateToWidth', () => {
  /** A dot in the middle of a 1-pixel-high row, thickened to `lineWidth`. */
  const row = (lineWidth: number) => {
    const v = new Float32Array(9)
    v[4] = 1
    return [...dilateToWidth(v, 9, 1, lineWidth)].map((x) => Math.round(x * 100) / 100)
  }

  it('matches plain dilation for odd whole widths', () => {
    expect(row(1)).toEqual([0, 0, 0, 0, 1, 0, 0, 0, 0])
    expect(row(3)).toEqual([0, 0, 0, 1, 1, 1, 0, 0, 0])
  })

  it('adds a partial ring for the leftover fraction', () => {
    expect(row(2)).toEqual([0, 0, 0, 0.5, 1, 0.5, 0, 0, 0])
    expect(row(1.5)).toEqual([0, 0, 0, 0.25, 1, 0.25, 0, 0, 0])
    expect(row(4)).toEqual([0, 0, 0.5, 1, 1, 1, 0.5, 0, 0])
  })

  it('keeps one pixel for widths of a pixel or less', () => {
    expect(row(0.3)).toEqual([0, 0, 0, 0, 1, 0, 0, 0, 0])
  })

  it('sums to the requested width', () => {
    for (const w of [1, 1.7, 2, 2.4, 5, 6.5]) {
      expect(row(w).reduce((a, b) => a + b, 0)).toBeCloseTo(w, 1)
    }
  })

  it('does not modify its input', () => {
    const v = new Float32Array(5)
    v[2] = 1
    dilateToWidth(v, 5, 1, 2)
    expect([...v]).toEqual([0, 0, 1, 0, 0])
  })
})

describe('normalizeMagnitude', () => {
  it('scales so strong edges read about 1, whatever the photo contrast', () => {
    for (const contrast of [0.1, 1]) {
      const m = new Float32Array(100)
      for (let i = 0; i < 20; i++) m[i] = contrast * (0.5 + i / 40)
      normalizeMagnitude(m)
      expect(m[19]).toBeGreaterThan(0.95)
      expect(m[19]).toBeLessThan(1.1)
      expect(m[50]).toBe(0)
    }
  })
  it('leaves an image with no edges alone', () => {
    const m = new Float32Array(4)
    normalizeMagnitude(m)
    expect([...m]).toEqual([0, 0, 0, 0])
  })
})

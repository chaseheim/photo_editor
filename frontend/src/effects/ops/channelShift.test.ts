import { describe, expect, it } from 'vitest'
import { createPixelBuffer, type PixelBuffer } from '../../engine/pixels'
import { EllipseTaper, fringeTaps, highlightMask, prismTaps, shiftChannels } from './channelShift'

/** A black image with one white vertical line at column `col`. */
function line(width: number, height: number, col: number, value = 255): PixelBuffer {
  const img = createPixelBuffer(width, height)
  for (let p = 0; p < width * height; p++) {
    const v = p % width === col ? value : 0
    img.data.set([v, v, v, 255], p * 4)
  }
  return img
}

const px = (img: PixelBuffer, x: number, y: number) => Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4))

describe('fringeTaps', () => {
  it.each(['red-cyan', 'green-magenta', 'red-blue', 'rgb'] as const)('%s weights add up to 1 per channel', (f) => {
    for (const taps of fringeTaps(f, 7)) {
      expect(taps.reduce((s, t) => s + t.weight, 0)).toBeCloseTo(1)
    }
  })
  it('puts red ahead of cyan for red-cyan', () => {
    const [r, g, b] = fringeTaps('red-cyan')
    expect(r[0].offset).toBe(1)
    expect(g[0].offset).toBe(-1)
    expect(b[0].offset).toBe(-1)
  })
  it('prism with 3 samples is the same as red-blue', () => {
    expect(prismTaps(3)).toEqual(fringeTaps('red-blue'))
  })
  it('prism spreads each channel over several samples', () => {
    const [r, g, b] = prismTaps(9)
    expect(g.length).toBeGreaterThan(3)
    expect(r.every((t) => t.offset > 0)).toBe(true)
    expect(b.every((t) => t.offset < 0)).toBe(true)
  })
})

describe('shiftChannels', () => {
  it('moves red forward and blue back along a uniform field', () => {
    const img = line(11, 3, 5)
    const out = shiftChannels(img, { taps: fringeTaps('red-blue'), field: { kind: 'uniform', dx: 2, dy: 0 } })
    expect(px(out, 7, 1)).toEqual([255, 0, 0, 255])
    expect(px(out, 3, 1)).toEqual([0, 0, 255, 255])
    expect(px(out, 5, 1)).toEqual([0, 255, 0, 255])
  })

  it('does not change its input and keeps alpha', () => {
    const img = line(6, 2, 2)
    img.data[3] = 100
    const before = new Uint8ClampedArray(img.data)
    const out = shiftChannels(img, { taps: fringeTaps('red-cyan'), field: { kind: 'uniform', dx: 1, dy: 1 } })
    expect(img.data).toEqual(before)
    expect(out.data[3]).toBe(100)
  })

  it('only lets highlights throw color', () => {
    // A dim line and a bright line; only the bright one is above the threshold.
    const img = line(20, 1, 15)
    img.data.set([100, 100, 100, 255], 5 * 4)
    const mask = highlightMask(img, 0.7)
    const out = shiftChannels(img, { taps: fringeTaps('red-blue'), field: { kind: 'uniform', dx: 2, dy: 0 }, highlights: mask })
    expect(px(out, 17, 0)[0]).toBe(255)
    expect(px(out, 7, 0)[0]).toBe(0)
    expect(px(out, 5, 0)).toEqual([100, 100, 100, 255])
  })

  it('blurs only the fringes with fringeBlur', () => {
    const img = line(30, 5, 15)
    const sharp = shiftChannels(img, { taps: fringeTaps('red-blue'), field: { kind: 'uniform', dx: 4, dy: 0 } })
    const soft = shiftChannels(img, { taps: fringeTaps('red-blue'), field: { kind: 'uniform', dx: 4, dy: 0 }, fringeBlur: 2 })
    expect(px(soft, 19, 2)[0]).toBeLessThan(px(sharp, 19, 2)[0])
    expect(px(soft, 20, 2)[0]).toBeGreaterThan(0)
  })

  it('leaves the protected center untouched in radial mode', () => {
    const img = createPixelBuffer(21, 21)
    for (let p = 0; p < 21 * 21; p++) {
      const v = (p * 37) % 256
      img.data.set([v, 255 - v, (v * 3) % 256, 255], p * 4)
    }
    const taper = new EllipseTaper(21, 21, 0.5, 1)
    const out = shiftChannels(img, { taps: fringeTaps('red-cyan'), field: { kind: 'radial', shift: 3, taper } })
    expect(px(out, 10, 10)).toEqual(px(img, 10, 10))
    expect(px(out, 12, 10)).toEqual(px(img, 12, 10))
    expect(px(out, 0, 0)).not.toEqual(px(img, 0, 0))
  })
})

describe('EllipseTaper', () => {
  it('is 0 inside the ellipse and 1 at the corners', () => {
    const t = new EllipseTaper(200, 100, 0.4, 1)
    expect(t.weightAt(100, 50)).toBe(0)
    expect(t.weightAt(130, 50)).toBe(0)
    expect(t.weightAt(0, 0)).toBeCloseTo(1, 1)
  })
  it('follows the photo aspect ratio', () => {
    const t = new EllipseTaper(400, 100, 0.5, 1)
    // Halfway to the side edge and halfway to the top edge are both on the ellipse.
    expect(t.weightAt(299.5, 49.5)).toBe(0)
    expect(t.weightAt(199.5, 74.5)).toBe(0)
    expect(t.weightAt(380, 49.5)).toBeGreaterThan(0)
  })
  it('rises smoothly and monotonically outward', () => {
    const t = new EllipseTaper(100, 100, 0.3, 1)
    let last = 0
    for (let x = 50; x < 100; x++) {
      const w = t.weightAt(x, x)
      expect(w).toBeGreaterThanOrEqual(last)
      last = w
    }
  })
  it('reaches full strength sooner with a smaller falloff', () => {
    const slow = new EllipseTaper(100, 100, 0.3, 1)
    const fast = new EllipseTaper(100, 100, 0.3, 0.2)
    expect(fast.weightAt(85, 85)).toBeGreaterThan(slow.weightAt(85, 85))
    expect(fast.weightAt(85, 85)).toBe(1)
  })
})

describe('highlightMask', () => {
  it('is 0 for dark and 1 for bright pixels', () => {
    const img = createPixelBuffer(2, 1)
    img.data.set([20, 20, 20, 255, 250, 250, 250, 255])
    const m = highlightMask(img, 0.5)
    expect(m[0]).toBe(0)
    expect(m[1]).toBe(1)
  })
})

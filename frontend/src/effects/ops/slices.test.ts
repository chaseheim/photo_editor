import { describe, expect, it } from 'vitest'
import { createPixelBuffer, type PixelBuffer } from '../../engine/pixels'
import { maskRowWeights, planSlices, renderSlices, transposeMask, transposePixels, type Slice, type SlicePlanOptions } from './slices'

const plan: SlicePlanOptions = {
  count: 50,
  thickness: 10,
  variation: 0.5,
  minOffset: 20,
  maxOffset: 100,
  direction: 'forward',
  clustering: 0,
  channelSplit: 0,
  seed: 1,
  rowWeights: null,
}

/** A row-gradient photo: red = x * 10, green = y * 10, blue 0. */
function gradient(width: number, height: number): PixelBuffer {
  const img = createPixelBuffer(width, height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) img.data.set([x * 10, y * 10, 0, 255], (y * width + x) * 4)
  }
  return img
}

const px = (img: PixelBuffer, x: number, y: number) => Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4))

/** One strip covering exactly row `row` of a photo `height` rows tall. */
const rowSlice = (row: number, height: number, change: Partial<Slice> = {}): Slice => ({
  center: (row + 0.5) / height,
  thickness: 1,
  offset: 0,
  split: 0,
  cut: 0.5,
  ...change,
})

describe('planSlices', () => {
  it('gives the same strips for the same seed, and keeps strips when the count changes', () => {
    const a = planSlices(plan)
    expect(planSlices(plan)).toEqual(a)
    expect(planSlices({ ...plan, count: 20 })).toEqual(a.slice(0, 20))
    expect(planSlices({ ...plan, seed: 2 })).not.toEqual(a)
  })

  it('keeps offsets within the range and moves the chosen way', () => {
    const forward = planSlices(plan)
    expect(forward.every((s) => s.offset >= 20 && s.offset <= 100)).toBe(true)
    expect(planSlices({ ...plan, direction: 'back' }).every((s) => s.offset <= -20 && s.offset >= -100)).toBe(true)
    const both = planSlices({ ...plan, direction: 'both' })
    expect(both.some((s) => s.offset > 0) && both.some((s) => s.offset < 0)).toBe(true)
    // Min above max still works.
    expect(planSlices({ ...plan, minOffset: 100, maxOffset: 20 }).every((s) => s.offset >= 20 && s.offset <= 100)).toBe(true)
  })

  it('varies thickness around the typical value, never below 1 px', () => {
    const even = planSlices({ ...plan, variation: 0 })
    expect(even.every((s) => s.thickness === 10)).toBe(true)
    const varied = planSlices({ ...plan, variation: 1 })
    expect(varied.every((s) => s.thickness >= 1 && s.thickness <= 20)).toBe(true)
    expect(new Set(varied.map((s) => s.thickness)).size).toBeGreaterThan(10)
  })

  it('places strips only on rows with source', () => {
    const rows = new Float64Array(100)
    rows.fill(5, 60, 80)
    const slices = planSlices({ ...plan, rowWeights: rows })
    expect(slices.every((s) => s.center >= 0.6 && s.center <= 0.8)).toBe(true)
    expect(planSlices({ ...plan, rowWeights: new Float64Array(100) })).toEqual([])
  })

  it('gathers strips into bands when clustering', () => {
    const spreadOf = (clustering: number) => {
      const centers = planSlices({ ...plan, count: 60, clustering }).map((s) => Math.round(s.center * 50))
      return new Set(centers).size
    }
    expect(spreadOf(1)).toBeLessThan(spreadOf(0))
  })
})

describe('renderSlices', () => {
  const shift = { mode: 'shift' as const, trailFade: 0, scale: 1 }

  it('moves a whole row and leaves the rest transparent', () => {
    const img = gradient(10, 3)
    const out = renderSlices(img, undefined, [rowSlice(1, 3, { offset: 3 })], shift)
    expect(px(out, 5, 1)).toEqual([20, 10, 0, 255])
    // Nothing moves into the first 3 pixels, and other rows are empty.
    expect(px(out, 2, 1)[3]).toBe(0)
    expect(px(out, 5, 0)[3]).toBe(0)
  })

  it('moves back with a negative offset and blends between pixels', () => {
    const img = gradient(10, 1)
    const back = renderSlices(img, undefined, [rowSlice(0, 1, { offset: -2 })], shift)
    expect(px(back, 0, 0)).toEqual([20, 0, 0, 255])
    expect(px(back, 9, 0)[3]).toBe(0)
    const half = renderSlices(img, undefined, [rowSlice(0, 1, { offset: 1.5 })], shift)
    expect(px(half, 5, 0)[0]).toBe(35)
  })

  it('takes only source pixels from the mask', () => {
    const img = gradient(10, 1)
    const mask = new Float32Array(10)
    mask[2] = 1
    const out = renderSlices(img, mask, [rowSlice(0, 1, { offset: 4 })], shift)
    expect(px(out, 6, 0)).toEqual([20, 0, 0, 255])
    expect(px(out, 7, 0)[3]).toBe(0)
    expect(px(out, 2, 0)[3]).toBe(0)
  })

  it('anti-aliases strip edges by how much of a row they cover', () => {
    const img = gradient(4, 4)
    const out = renderSlices(img, undefined, [{ ...rowSlice(1, 4), center: 0.25 + 0.25 / 4, thickness: 0.5 }], shift)
    expect(px(out, 0, 1)[3]).toBe(128)
  })

  it('smears source pixels into a fading streak as long as the offset', () => {
    const img = gradient(12, 1)
    const mask = new Float32Array(12)
    mask[3] = 1
    const out = renderSlices(img, mask, [rowSlice(0, 1, { offset: 4 })], { mode: 'smear', trailFade: 1, scale: 1 })
    expect(px(out, 3, 0)).toEqual([30, 0, 0, 255])
    expect(px(out, 5, 0).slice(0, 3)).toEqual([30, 0, 0])
    const alphas = [4, 5, 6, 7].map((x) => px(out, x, 0)[3])
    expect(alphas).toEqual([...alphas].sort((a, b) => b - a))
    expect(px(out, 8, 0)[3]).toBe(0)
  })

  it('smears from the cut point when there is no mask', () => {
    const img = gradient(10, 1)
    const out = renderSlices(img, undefined, [rowSlice(0, 1, { offset: 3, cut: 0.5 })], { mode: 'smear', trailFade: 0, scale: 1 })
    // Pixels 0-4 are source; pixel 4 is dragged over 5-7.
    expect([5, 6, 7].map((x) => px(out, x, 0))).toEqual([
      [40, 0, 0, 255],
      [40, 0, 0, 255],
      [40, 0, 0, 255],
    ])
    expect(px(out, 8, 0)[3]).toBe(0)
  })

  it('splits red ahead of the strip and blue behind it', () => {
    const img = createPixelBuffer(9, 1)
    img.data.set([200, 200, 200, 255], 4 * 4)
    const mask = new Float32Array(9)
    mask[4] = 1
    const out = renderSlices(img, mask, [rowSlice(0, 1, { split: 2 })], shift)
    expect(px(out, 6, 0)).toEqual([200, 0, 0, 255])
    expect(px(out, 2, 0)).toEqual([0, 0, 200, 255])
    expect(px(out, 4, 0)).toEqual([0, 200, 0, 255])
  })

  it('scales strips and offsets for a smaller preview', () => {
    const out = renderSlices(gradient(10, 4), undefined, [{ ...rowSlice(0, 4), center: 0.5, thickness: 4, offset: 4 }], {
      ...shift,
      scale: 0.5,
    })
    // 2 rows thick around the middle, moved 2 px.
    expect([0, 1, 2, 3].map((y) => px(out, 5, y)[3])).toEqual([0, 255, 255, 0])
    expect(px(out, 5, 1)[0]).toBe(30)
  })
})

describe('helpers', () => {
  it('sums mask rows', () => {
    expect(Array.from(maskRowWeights(new Float32Array([1, 0.5, 0, 0]), 2, 2)!)).toEqual([1.5, 0])
    expect(maskRowWeights(undefined, 2, 2)).toBeNull()
  })

  it('transposes pixels and masks', () => {
    const img = gradient(3, 2)
    const t = transposePixels(img)
    expect([t.width, t.height]).toEqual([2, 3])
    expect(px(t, 1, 2)).toEqual(px(img, 2, 1))
    expect(transposePixels(t)).toEqual(img)
    expect(Array.from(transposeMask(new Float32Array([1, 2, 3, 4, 5, 6]), 3, 2))).toEqual([1, 4, 2, 5, 3, 6])
  })
})

import { describe, expect, it } from 'vitest'
import type { Area, AreaMask, AreaShape } from './geometry'
import { renderAreaMask } from './mask'

let nextId = 0
const area = (shape: AreaShape, mode: Area['mode'] = 'include'): Area => ({ id: String(nextId++), mode, shape })
const mask = (areas: Area[], softness = 0): AreaMask => ({ areas, softness })
const at = (m: Float32Array, width: number, x: number, y: number) => m[y * width + x]
const sum = (m: Float32Array) => m.reduce((s, v) => s + v, 0)

describe('renderAreaMask', () => {
  it('returns null when there are no areas', () => {
    expect(renderAreaMask(mask([]), 10, 10)).toBeNull()
  })

  it('fills a pixel-aligned box exactly', () => {
    const m = renderAreaMask(mask([area({ kind: 'box', x: 0.2, y: 0.2, width: 0.5, height: 0.3 })]), 10, 10)!
    expect(at(m, 10, 2, 2)).toBe(1)
    expect(at(m, 10, 6, 4)).toBe(1)
    expect(at(m, 10, 7, 4)).toBe(0)
    expect(at(m, 10, 2, 5)).toBe(0)
    expect(sum(m)).toBeCloseTo(15)
  })

  it('gives partly covered edge pixels a partial value', () => {
    const m = renderAreaMask(mask([area({ kind: 'box', x: 0.25, y: 0, width: 0.5, height: 1 })]), 10, 1)!
    expect(at(m, 10, 2, 0)).toBeCloseTo(0.5)
    expect(at(m, 10, 7, 0)).toBeCloseTo(0.5)
    expect(sum(m)).toBeCloseTo(5)
  })

  it('draws an ellipse with about the right area', () => {
    const m = renderAreaMask(mask([area({ kind: 'ellipse', cx: 0.5, cy: 0.5, rx: 0.4, ry: 0.4 })]), 100, 100)!
    expect(sum(m) / (Math.PI * 40 * 40)).toBeCloseTo(1, 2)
    expect(at(m, 100, 50, 50)).toBe(1)
    expect(at(m, 100, 2, 2)).toBe(0)
  })

  it('keeps a round circle round on a wide photo', () => {
    // 200 x 100 photo: a 20-pixel radius is 0.1 of the width and 0.2 of the height.
    const m = renderAreaMask(mask([area({ kind: 'ellipse', cx: 0.5, cy: 0.5, rx: 0.1, ry: 0.2 })]), 200, 100)!
    expect(sum(m) / (Math.PI * 20 * 20)).toBeCloseTo(1, 1)
  })

  it('fills a freeform triangle', () => {
    const tri: AreaShape = { kind: 'freeform', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }] }
    const m = renderAreaMask(mask([area(tri)]), 100, 100)!
    expect(sum(m)).toBeCloseTo(5000, -1)
    expect(at(m, 100, 10, 10)).toBe(1)
    expect(at(m, 100, 90, 90)).toBe(0)
  })

  it('fills a freehand loop that crosses itself', () => {
    // A bow tie: both halves are filled.
    const bow: AreaShape = { kind: 'freeform', points: [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 0 }, { x: 0, y: 1 }] }
    const m = renderAreaMask(mask([area(bow)]), 100, 100)!
    expect(at(m, 100, 5, 50)).toBe(1)
    expect(at(m, 100, 95, 50)).toBe(1)
    expect(at(m, 100, 50, 5)).toBe(0)
  })

  it('merges overlapping include areas without going over 1', () => {
    const a = area({ kind: 'box', x: 0, y: 0, width: 0.6, height: 1 })
    const b = area({ kind: 'box', x: 0.4, y: 0, width: 0.6, height: 1 })
    const m = renderAreaMask(mask([a, b]), 10, 1)!
    expect([...m]).toEqual(new Array(10).fill(1))
  })

  it('cuts exclude areas out of include areas', () => {
    const inc = area({ kind: 'box', x: 0, y: 0, width: 0.8, height: 1 })
    const exc = area({ kind: 'box', x: 0.5, y: 0, width: 0.5, height: 1 }, 'exclude')
    const m = renderAreaMask(mask([exc, inc]), 10, 1)!
    expect([...m]).toEqual([1, 1, 1, 1, 1, 0, 0, 0, 0, 0])
  })

  it('covers the whole photo except exclude areas when there are no include areas', () => {
    const exc = area({ kind: 'box', x: 0.5, y: 0, width: 0.5, height: 1 }, 'exclude')
    const m = renderAreaMask(mask([exc]), 10, 1)!
    expect([...m]).toEqual([1, 1, 1, 1, 1, 0, 0, 0, 0, 0])
  })

  it('ignores the parts of a shape past the photo edges', () => {
    const m = renderAreaMask(mask([area({ kind: 'box', x: -1, y: -1, width: 3, height: 3 })]), 4, 4)!
    expect([...m]).toEqual(new Array(16).fill(1))
  })

  it('softens the edge, scaled to the preview size', () => {
    const shape: AreaShape = { kind: 'box', x: 0, y: 0, width: 0.5, height: 1 }
    const hard = renderAreaMask(mask([area(shape)]), 100, 1)!
    const soft = renderAreaMask(mask([area(shape)], 40), 100, 1)!
    expect(hard[45]).toBe(1)
    expect(soft[45]).toBeLessThan(0.95)
    expect(soft[55]).toBeGreaterThan(0.05)
    expect(soft[10]).toBeCloseTo(1)
    // The same softness at half size is half as wide in pixels.
    const half = renderAreaMask(mask([area(shape)], 40), 50, 1, 0.5)!
    expect(half[20]).toBeCloseTo(soft[40], 1)
  })
})

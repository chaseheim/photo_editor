import { describe, expect, it } from 'vitest'
import {
  addArea,
  areaNames,
  areaMaskKey,
  boundsFromCorners,
  emptyAreaMask,
  fitShapeToBounds,
  isShapeUsable,
  MAX_AREAS,
  removeArea,
  replaceArea,
  sanitizeAreaMask,
  shapeBounds,
  shapeInBounds,
  simplifyPath,
  translateShape,
  type Area,
  type AreaShape,
} from './geometry'

const box: AreaShape = { kind: 'box', x: 0.1, y: 0.2, width: 0.3, height: 0.4 }
const ellipse: AreaShape = { kind: 'ellipse', cx: 0.5, cy: 0.5, rx: 0.2, ry: 0.1 }
const tri: AreaShape = { kind: 'freeform', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5, y: 1 }] }

describe('area geometry', () => {
  it('finds the bounds of each shape', () => {
    expect(shapeBounds(box)).toEqual({ x: 0.1, y: 0.2, width: 0.3, height: 0.4 })
    const e = shapeBounds(ellipse)
    expect(e.x).toBeCloseTo(0.3)
    expect(e.width).toBeCloseTo(0.4)
    expect(e.height).toBeCloseTo(0.2)
    expect(shapeBounds(tri)).toEqual({ x: 0, y: 0, width: 1, height: 1 })
  })

  it('builds boxes and ellipses from two corners in any order', () => {
    const b = boundsFromCorners({ x: 0.6, y: 0.8 }, { x: 0.2, y: 0.4 })
    expect(b.x).toBeCloseTo(0.2)
    expect(b.width).toBeCloseTo(0.4)
    expect(shapeInBounds('ellipse', b)).toMatchObject({ kind: 'ellipse', rx: expect.closeTo(0.2), ry: expect.closeTo(0.2) })
  })

  it('moves shapes', () => {
    expect(translateShape(box, 0.1, -0.1)).toMatchObject({ x: expect.closeTo(0.2), y: expect.closeTo(0.1) })
    expect(translateShape(ellipse, 0.1, 0)).toMatchObject({ cx: expect.closeTo(0.6) })
    const moved = translateShape(tri, 0.5, 0.5)
    expect(moved.kind === 'freeform' && moved.points[2]).toEqual({ x: 1, y: 1.5 })
  })

  it('resizes shapes to new bounds', () => {
    const to = { x: 0, y: 0, width: 0.5, height: 0.5 }
    expect(fitShapeToBounds(box, to)).toEqual({ kind: 'box', ...to })
    expect(fitShapeToBounds(ellipse, to)).toEqual({ kind: 'ellipse', cx: 0.25, cy: 0.25, rx: 0.25, ry: 0.25 })
    const t = fitShapeToBounds(tri, to)
    expect(t.kind === 'freeform' && t.points).toEqual([{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 0.25, y: 0.5 }])
  })

  it('simplifies freehand paths but keeps corners', () => {
    const line = Array.from({ length: 101 }, (_, i) => ({ x: i / 100, y: 0 }))
    const path = [...line, { x: 1, y: 1 }]
    expect(simplifyPath(path, 0.001)).toEqual([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }])
  })

  it('rejects shapes that cover nothing', () => {
    expect(isShapeUsable(box)).toBe(true)
    expect(isShapeUsable({ ...box, width: 0 })).toBe(false)
    expect(isShapeUsable({ kind: 'freeform', points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] })).toBe(false)
  })

  it('adds, replaces and removes areas', () => {
    const a: Area = { id: 'a', mode: 'include', shape: box }
    let m = addArea(emptyAreaMask(), a)
    m = addArea(m, { id: 'b', mode: 'exclude', shape: ellipse })
    m = replaceArea(m, { ...a, mode: 'exclude' })
    expect(m.areas.map((x) => [x.id, x.mode])).toEqual([['a', 'exclude'], ['b', 'exclude']])
    expect(removeArea(m, 'a').areas.map((x) => x.id)).toEqual(['b'])
  })

  it('stops adding at the area limit', () => {
    let m = emptyAreaMask()
    for (let i = 0; i < MAX_AREAS + 3; i++) m = addArea(m, { id: String(i), mode: 'include', shape: box })
    expect(m.areas).toHaveLength(MAX_AREAS)
  })

  it('round-trips through JSON', () => {
    const m = { areas: [{ id: 'a', mode: 'exclude' as const, shape: tri }, { id: 'b', mode: 'include' as const, shape: box }], softness: 12 }
    expect(sanitizeAreaMask(JSON.parse(JSON.stringify(m)))).toEqual(m)
  })

  it('repairs bad saved data', () => {
    const m = sanitizeAreaMask({
      softness: 9999,
      areas: [
        { id: 'a', mode: 'sideways', shape: box },
        { id: 'a', mode: 'include', shape: ellipse },
        { id: 'c', shape: { kind: 'box', x: 'left', y: 0, width: 1, height: 1 } },
        { id: 'd', shape: { kind: 'star' } },
        { id: 'e', shape: { kind: 'ellipse', cx: 0, cy: 0, rx: -1, ry: 1 } },
        { id: 'f', shape: { kind: 'box', x: 1e9, y: 0, width: 1, height: 1 } },
        null,
      ],
    })
    expect(m.softness).toBe(500)
    expect(m.areas).toHaveLength(2)
    expect(m.areas[0]).toEqual({ id: 'a', mode: 'include', shape: box })
    expect(m.areas[1].id).not.toBe('a')
    expect(sanitizeAreaMask('nope')).toEqual(emptyAreaMask())
  })

  it('keys masks by look, not by id', () => {
    const a = { areas: [{ id: 'a', mode: 'include' as const, shape: box }], softness: 0 }
    const b = { areas: [{ id: 'b', mode: 'include' as const, shape: box }], softness: 0 }
    expect(areaMaskKey(a)).toBe(areaMaskKey(b))
    expect(areaMaskKey(a)).not.toBe(areaMaskKey({ ...a, softness: 1 }))
  })
})

describe('areaNames', () => {
  it('numbers areas per shape in list order', () => {
    const names = areaNames([
      { id: 'a', mode: 'include', shape: box },
      { id: 'b', mode: 'include', shape: ellipse },
      { id: 'c', mode: 'exclude', shape: box },
      { id: 'd', mode: 'include', shape: tri },
    ])
    expect([...names.values()]).toEqual(['Box 1', 'Circle 1', 'Box 2', 'Freeform 1'])
  })
})

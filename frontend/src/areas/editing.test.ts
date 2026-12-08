import { describe, expect, it } from 'vitest'
import {
  constrainCorner,
  containRect,
  dragBounds,
  finishFreeform,
  handlePosition,
  moveShape,
  resizeBounds,
  resizeShape,
  squareRatio,
  toPhotoPoint,
} from './editing'
import { MAX_FREEFORM_POINTS, shapeBounds, type AreaShape } from './geometry'

const closeTo = (n: number) => expect.closeTo(n, 6)

describe('area editing geometry', () => {
  it('finds where a photo sits when scaled to fit', () => {
    expect(containRect(400, 400, 2)).toEqual({ left: 0, top: 100, width: 400, height: 200 })
    expect(containRect(400, 100, 2)).toEqual({ left: 100, top: 0, width: 200, height: 100 })
    expect(containRect(0, 100, 2).width).toBe(0)
    expect(toPhotoPoint({ left: 100, top: 0, width: 200, height: 100 }, 200, 25)).toEqual({ x: 0.5, y: 0.25 })
  })

  it('keeps shapes square on screen when constrained', () => {
    // On a 2:1 photo a screen square is half as wide, as a fraction, as it is tall.
    const ratio = squareRatio(2)
    expect(ratio).toBe(0.5)
    expect(constrainCorner({ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.9 }, ratio)).toEqual({ x: closeTo(0.7), y: closeTo(0.9) })
    expect(constrainCorner({ x: 0.5, y: 0.5 }, { x: 0.1, y: 0.4 }, ratio)).toEqual({ x: closeTo(0.1), y: closeTo(-0.3) })
    const b = dragBounds({ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.9 }, ratio)
    expect(b.width * 2).toBeCloseTo(b.height)
    expect(dragBounds({ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.9 }, null)).toMatchObject({ width: closeTo(0.1), height: closeTo(0.4) })
  })

  it('places handles on the bounds', () => {
    expect(handlePosition('nw')).toEqual({ x: 0, y: 0 })
    expect(handlePosition('e')).toEqual({ x: 1, y: 0.5 })
    expect(handlePosition('s')).toEqual({ x: 0.5, y: 1 })
  })

  it('resizes from a handle, flipping past the opposite side', () => {
    const start = { x: 0.2, y: 0.2, width: 0.4, height: 0.4 }
    expect(resizeBounds(start, 'se', 0.1, 0.2, null)).toEqual({ x: 0.2, y: 0.2, width: closeTo(0.5), height: closeTo(0.6) })
    expect(resizeBounds(start, 'w', 0.1, 0.5, null)).toEqual({ x: closeTo(0.3), y: 0.2, width: closeTo(0.3), height: closeTo(0.4) })
    expect(resizeBounds(start, 'e', -0.6, 0, null)).toEqual({ x: closeTo(0), y: 0.2, width: closeTo(0.2), height: closeTo(0.4) })
  })

  it('keeps the ratio while resizing when asked', () => {
    const start = { x: 0.2, y: 0.2, width: 0.4, height: 0.4 }
    const corner = resizeBounds(start, 'se', 0.2, 0, 1)
    expect(corner).toEqual({ x: closeTo(0.2), y: closeTo(0.2), width: closeTo(0.6), height: closeTo(0.6) })
    // Dragging the top-left corner keeps the bottom-right corner in place.
    const nw = resizeBounds(start, 'nw', -0.1, 0, 1)
    expect(nw.x + nw.width).toBeCloseTo(0.6)
    expect(nw.y + nw.height).toBeCloseTo(0.6)
    expect(nw.width).toBeCloseTo(0.5)
    // A side handle grows the other dimension around its center.
    const side = resizeBounds(start, 'e', 0.2, 0, 1)
    expect(side).toEqual({ x: closeTo(0.2), y: closeTo(0.1), width: closeTo(0.6), height: closeTo(0.6) })
  })

  it('resizes each kind of shape', () => {
    const ellipse: AreaShape = { kind: 'ellipse', cx: 0.5, cy: 0.5, rx: 0.1, ry: 0.1 }
    expect(resizeShape(ellipse, 'e', 0.2, 0, null)).toEqual({ kind: 'ellipse', cx: closeTo(0.6), cy: 0.5, rx: closeTo(0.2), ry: closeTo(0.1) })
    const tri: AreaShape = { kind: 'freeform', points: [{ x: 0, y: 0 }, { x: 0.2, y: 0 }, { x: 0, y: 0.2 }] }
    const big = resizeShape(tri, 'se', 0.2, 0.2, null)
    expect(shapeBounds(big)).toEqual({ x: 0, y: 0, width: closeTo(0.4), height: closeTo(0.4) })
  })

  it('moves shapes but keeps their center on the photo', () => {
    const box: AreaShape = { kind: 'box', x: 0.4, y: 0.4, width: 0.2, height: 0.2 }
    expect(moveShape(box, 0.1, -0.1)).toEqual({ kind: 'box', x: closeTo(0.5), y: closeTo(0.3), width: 0.2, height: 0.2 })
    expect(moveShape(box, 5, 5)).toEqual({ kind: 'box', x: closeTo(0.9), y: closeTo(0.9), width: 0.2, height: 0.2 })
  })

  it('turns a freehand drag into a compact outline', () => {
    const drag = Array.from({ length: 200 }, (_, i) => ({ x: i / 200, y: i < 100 ? 0 : (i - 100) / 100 }))
    const shape = finishFreeform(drag, 0.001)
    expect(shape.kind === 'freeform' && shape.points.length).toBeLessThan(10)
    const noisy = Array.from({ length: MAX_FREEFORM_POINTS * 2 }, (_, i) => ({ x: Math.random(), y: i / (MAX_FREEFORM_POINTS * 2) }))
    const capped = finishFreeform(noisy, 0)
    expect(capped.kind === 'freeform' && capped.points.length).toBe(MAX_FREEFORM_POINTS)
  })
})

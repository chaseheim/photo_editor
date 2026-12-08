/**
 * Geometry for drawing and editing areas by hand: where the photo sits on
 * screen, dragging out and resizing shapes, and Shift-to-constrain. No DOM or
 * React, so it can be unit tested; components/AreaEditor.tsx wires it to the
 * pointer.
 */
import {
  boundsFromCorners,
  fitShapeToBounds,
  MAX_FREEFORM_POINTS,
  shapeBounds,
  simplifyPath,
  translateShape,
  type AreaShape,
  type Bounds,
  type Point,
} from './geometry'

/** A rectangle in screen pixels. */
export interface ScreenRect {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

/**
 * Where a photo with `aspect` (width / height) is drawn inside a box of the
 * given size when scaled to fit, as the preview canvas does (object-fit: contain).
 */
export function containRect(boxWidth: number, boxHeight: number, aspect: number): ScreenRect {
  if (!(boxWidth > 0 && boxHeight > 0 && aspect > 0)) return { left: 0, top: 0, width: 0, height: 0 }
  const width = Math.min(boxWidth, boxHeight * aspect)
  const height = width / aspect
  return { left: (boxWidth - width) / 2, top: (boxHeight - height) / 2, width, height }
}

/** A point on screen as a fraction of the photo rect. */
export function toPhotoPoint(rect: ScreenRect, x: number, y: number): Point {
  return { x: rect.width > 0 ? (x - rect.left) / rect.width : 0, y: rect.height > 0 ? (y - rect.top) / rect.height : 0 }
}

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

export function clampPoint(p: Point): Point {
  return { x: clamp01(p.x), y: clamp01(p.y) }
}

/**
 * The width / height ratio, in photo fractions, of a shape that is square on
 * screen. On a 3:2 photo a square is 2/3 as wide (as a fraction) as it is tall.
 */
export function squareRatio(photoAspect: number): number {
  return photoAspect > 0 ? 1 / photoAspect : 1
}

/**
 * The corner opposite `anchor` for a drag to `to`, adjusted so the box has
 * width / height = `ratio` (in photo fractions). Grows to the larger side.
 */
export function constrainCorner(anchor: Point, to: Point, ratio: number): Point {
  const dx = to.x - anchor.x
  const dy = to.y - anchor.y
  let w = Math.abs(dx)
  let h = Math.abs(dy)
  if (w > h * ratio) h = w / ratio
  else w = h * ratio
  return { x: anchor.x + (dx < 0 ? -w : w), y: anchor.y + (dy < 0 ? -h : h) }
}

/** Bounds of a box or circle dragged from `anchor` to `to`, square on screen when `ratio` is given. */
export function dragBounds(anchor: Point, to: Point, ratio: number | null): Bounds {
  return boundsFromCorners(anchor, ratio ? constrainCorner(anchor, to, ratio) : to)
}

/** The eight resize handles of a bounding box. */
export const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const
export type Handle = (typeof HANDLES)[number]

/** Where a handle sits on the bounds, as fractions of its width and height. */
export function handlePosition(handle: Handle): Point {
  return {
    x: handle.includes('w') ? 0 : handle.includes('e') ? 1 : 0.5,
    y: handle.includes('n') ? 0 : handle.includes('s') ? 1 : 0.5,
  }
}

/**
 * Bounds after dragging `handle` by (dx, dy), in photo fractions. Dragging
 * past the opposite side flips the box. With `ratio` (width / height) set,
 * the box keeps that shape: corners grow to the larger side, and side handles
 * resize the other dimension around its center.
 */
export function resizeBounds(start: Bounds, handle: Handle, dx: number, dy: number, ratio: number | null): Bounds {
  let left = start.x
  let top = start.y
  let right = start.x + start.width
  let bottom = start.y + start.height
  if (handle.includes('w')) left += dx
  if (handle.includes('e')) right += dx
  if (handle.includes('n')) top += dy
  if (handle.includes('s')) bottom += dy
  const b = boundsFromCorners({ x: left, y: top }, { x: right, y: bottom })
  if (!ratio) return b

  const corner = handle.length === 2
  if (corner) {
    // Keep the opposite corner fixed.
    const anchor = {
      x: handle.includes('w') ? start.x + start.width : start.x,
      y: handle.includes('n') ? start.y + start.height : start.y,
    }
    const moved = { x: handle.includes('w') ? left : right, y: handle.includes('n') ? top : bottom }
    return dragBounds(anchor, moved, ratio)
  }
  if (handle === 'e' || handle === 'w') {
    const h = b.width / ratio
    return { x: b.x, y: start.y + start.height / 2 - h / 2, width: b.width, height: h }
  }
  const w = b.height * ratio
  return { x: start.x + start.width / 2 - w / 2, y: b.y, width: w, height: b.height }
}

/** The shape resized by dragging one of its bounding box handles. */
export function resizeShape(shape: AreaShape, handle: Handle, dx: number, dy: number, ratio: number | null): AreaShape {
  return fitShapeToBounds(shape, resizeBounds(shapeBounds(shape), handle, dx, dy, ratio))
}

/**
 * The shape moved by (dx, dy), stopped so its center stays on the photo and
 * it can't be lost off the edge.
 */
export function moveShape(shape: AreaShape, dx: number, dy: number): AreaShape {
  const b = shapeBounds(shape)
  const cx = b.x + b.width / 2
  const cy = b.y + b.height / 2
  return translateShape(shape, clamp01(cx + dx) - cx, clamp01(cy + dy) - cy)
}

/**
 * Turn the points of a freehand drag into a compact outline. `tolerance` is
 * how far, in photo fractions, the outline may stray from the drag.
 */
export function finishFreeform(points: readonly Point[], tolerance: number): AreaShape {
  let simple = simplifyPath(points, tolerance)
  // A very long, detailed drag: thin it out evenly so it stays storable.
  if (simple.length > MAX_FREEFORM_POINTS) {
    const step = simple.length / MAX_FREEFORM_POINTS
    simple = Array.from({ length: MAX_FREEFORM_POINTS }, (_, i) => simple[Math.floor(i * step)])
  }
  return { kind: 'freeform', points: simple }
}

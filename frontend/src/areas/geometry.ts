/**
 * Areas: shapes that limit where something applies on the photo, such as
 * where an effect layer shows. Plain data with no DOM, layer or UI
 * dependency, so the same code can serve layer masks today and other uses
 * later (for example a grid of cells, each with its own effect).
 *
 * Every coordinate is a fraction of the photo's size: x from 0 (left edge) to
 * 1 (right edge), y from 0 (top) to 1 (bottom). That keeps an area in the
 * same place at every preview size and in the full-size export. Shapes may
 * reach past the photo's edges; the part outside is simply ignored.
 */

/** A point as fractions of the photo's width and height. */
export interface Point {
  readonly x: number
  readonly y: number
}

/** An axis-aligned rectangle: top-left corner plus size. */
export interface Bounds {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface BoxShape extends Bounds {
  readonly kind: 'box'
}

/**
 * An ellipse. `rx` is a fraction of the photo's width and `ry` of its height,
 * so a round circle on a 3:2 photo has rx < ry.
 */
export interface EllipseShape {
  readonly kind: 'ellipse'
  readonly cx: number
  readonly cy: number
  readonly rx: number
  readonly ry: number
}

/** A closed outline through the points, last joined back to first. */
export interface FreeformShape {
  readonly kind: 'freeform'
  readonly points: readonly Point[]
}

export type AreaShape = BoxShape | EllipseShape | FreeformShape
export type AreaShapeKind = AreaShape['kind']

/** Include areas add to where something applies; exclude areas cut it away. */
export type AreaMode = 'include' | 'exclude'

export interface Area {
  /** Stable id, so a UI or another feature can point at one area. */
  readonly id: string
  readonly mode: AreaMode
  readonly shape: AreaShape
}

/**
 * A set of areas plus how soft their combined edge is. With no areas it
 * covers the whole photo.
 */
export interface AreaMask {
  readonly areas: readonly Area[]
  /** Width of the soft edge, in full-resolution pixels. 0 is a crisp (anti-aliased) edge. */
  readonly softness: number
}

export const MAX_AREAS = 64
export const MAX_FREEFORM_POINTS = 4000
export const MAX_SOFTNESS = 500
/** How far past the photo's edges a shape may reach, as a fraction of the photo. */
const COORD_LIMIT = 10

export function emptyAreaMask(): AreaMask {
  return { areas: [], softness: 0 }
}

/** Whether the mask limits anything, i.e. has at least one area. */
export function hasAreas(mask: AreaMask): boolean {
  return mask.areas.length > 0
}

/** A fresh id for a new area. */
export function newAreaId(): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  return `area-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** The smallest rectangle that holds the shape. */
export function shapeBounds(shape: AreaShape): Bounds {
  switch (shape.kind) {
    case 'box':
      return { x: shape.x, y: shape.y, width: shape.width, height: shape.height }
    case 'ellipse':
      return { x: shape.cx - shape.rx, y: shape.cy - shape.ry, width: shape.rx * 2, height: shape.ry * 2 }
    case 'freeform': {
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const p of shape.points) {
        minX = Math.min(minX, p.x)
        minY = Math.min(minY, p.y)
        maxX = Math.max(maxX, p.x)
        maxY = Math.max(maxY, p.y)
      }
      if (minX > maxX) return { x: 0, y: 0, width: 0, height: 0 }
      return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
    }
  }
}

/** The rectangle spanned by two corners, in either order. */
export function boundsFromCorners(a: Point, b: Point): Bounds {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }
}

/** A box or ellipse that fills `bounds`. */
export function shapeInBounds(kind: 'box' | 'ellipse', bounds: Bounds): BoxShape | EllipseShape {
  if (kind === 'box') return { kind, ...bounds }
  return {
    kind,
    cx: bounds.x + bounds.width / 2,
    cy: bounds.y + bounds.height / 2,
    rx: bounds.width / 2,
    ry: bounds.height / 2,
  }
}

/** The shape moved by (dx, dy). */
export function translateShape(shape: AreaShape, dx: number, dy: number): AreaShape {
  switch (shape.kind) {
    case 'box':
      return { ...shape, x: shape.x + dx, y: shape.y + dy }
    case 'ellipse':
      return { ...shape, cx: shape.cx + dx, cy: shape.cy + dy }
    case 'freeform':
      return { kind: 'freeform', points: shape.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) }
  }
}

/**
 * The shape stretched so that its bounds become `to`. Used to resize a shape
 * by dragging the handles of its bounding box.
 */
export function fitShapeToBounds(shape: AreaShape, to: Bounds): AreaShape {
  if (shape.kind !== 'freeform') return shapeInBounds(shape.kind === 'box' ? 'box' : 'ellipse', to)
  const from = shapeBounds(shape)
  const sx = from.width > 0 ? to.width / from.width : 0
  const sy = from.height > 0 ? to.height / from.height : 0
  return {
    kind: 'freeform',
    points: shape.points.map((p) => ({
      x: from.width > 0 ? to.x + (p.x - from.x) * sx : to.x + to.width / 2,
      y: from.height > 0 ? to.y + (p.y - from.y) * sy : to.y + to.height / 2,
    })),
  }
}

/** Distance from p to the segment a-b, in the units of the points. */
function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/**
 * Drop points that barely change a path's outline (Ramer-Douglas-Peucker), so
 * a freehand drag with thousands of pointer events is stored compactly.
 * `tolerance` is in the points' own units.
 */
export function simplifyPath(points: readonly Point[], tolerance: number): Point[] {
  if (points.length <= 2) return [...points]
  const keep = new Uint8Array(points.length)
  keep[0] = 1
  keep[points.length - 1] = 1
  const stack: [number, number][] = [[0, points.length - 1]]
  while (stack.length > 0) {
    const [start, end] = stack.pop() as [number, number]
    let worst = -1
    let worstDist = tolerance
    for (let i = start + 1; i < end; i++) {
      const d = distanceToSegment(points[i], points[start], points[end])
      if (d > worstDist) {
        worst = i
        worstDist = d
      }
    }
    if (worst >= 0) {
      keep[worst] = 1
      stack.push([start, worst], [worst, end])
    }
  }
  return points.filter((_, i) => keep[i] === 1)
}

/** Whether a shape covers any space at all, so the UI can drop a stray click. */
export function isShapeUsable(shape: AreaShape): boolean {
  const b = shapeBounds(shape)
  if (!(b.width > 0 && b.height > 0)) return false
  return shape.kind !== 'freeform' || shape.points.length >= 3
}

const isCoord = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= COORD_LIMIT
const isSize = (v: unknown): v is number => isCoord(v) && v >= 0

/** Turn untrusted data into a valid shape, or null if it can't be one. */
export function sanitizeShape(raw: unknown): AreaShape | null {
  if (raw === null || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  let shape: AreaShape | null = null
  if (r.kind === 'box' && isCoord(r.x) && isCoord(r.y) && isSize(r.width) && isSize(r.height)) {
    shape = { kind: 'box', x: r.x, y: r.y, width: r.width, height: r.height }
  } else if (r.kind === 'ellipse' && isCoord(r.cx) && isCoord(r.cy) && isSize(r.rx) && isSize(r.ry)) {
    shape = { kind: 'ellipse', cx: r.cx, cy: r.cy, rx: r.rx, ry: r.ry }
  } else if (r.kind === 'freeform' && Array.isArray(r.points) && r.points.length <= MAX_FREEFORM_POINTS) {
    const points: Point[] = []
    for (const p of r.points as unknown[]) {
      if (p === null || typeof p !== 'object') return null
      const { x, y } = p as Record<string, unknown>
      if (!isCoord(x) || !isCoord(y)) return null
      points.push({ x, y })
    }
    shape = { kind: 'freeform', points }
  }
  return shape && isShapeUsable(shape) ? shape : null
}

/** Turn untrusted data into a valid area, or null. */
export function sanitizeArea(raw: unknown): Area | null {
  if (raw === null || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const shape = sanitizeShape(r.shape)
  if (!shape) return null
  const id = typeof r.id === 'string' && r.id.length > 0 && r.id.length <= 64 ? r.id : newAreaId()
  return { id, mode: r.mode === 'exclude' ? 'exclude' : 'include', shape }
}

/**
 * Turn untrusted data into a valid mask. Bad areas are dropped, repeated ids
 * replaced, and softness clamped.
 */
export function sanitizeAreaMask(raw: unknown): AreaMask {
  if (raw === null || typeof raw !== 'object') return emptyAreaMask()
  const r = raw as Record<string, unknown>
  const areas: Area[] = []
  const ids = new Set<string>()
  for (const item of Array.isArray(r.areas) ? (r.areas as unknown[]) : []) {
    if (areas.length >= MAX_AREAS) break
    const area = sanitizeArea(item)
    if (!area) continue
    const unique = ids.has(area.id) ? { ...area, id: newAreaId() } : area
    ids.add(unique.id)
    areas.push(unique)
  }
  const s = typeof r.softness === 'number' && Number.isFinite(r.softness) ? r.softness : 0
  return { areas, softness: Math.min(MAX_SOFTNESS, Math.max(0, s)) }
}

/**
 * A stable string for everything that changes how the mask looks (ids
 * don't), used as a cache key.
 */
export function areaMaskKey(mask: AreaMask): string {
  return JSON.stringify([mask.softness, mask.areas.map((a) => [a.mode, a.shape])])
}

/** Add an area to the end of the mask. Does nothing once MAX_AREAS is reached. */
export function addArea(mask: AreaMask, area: Area): AreaMask {
  if (mask.areas.length >= MAX_AREAS) return mask
  return { ...mask, areas: [...mask.areas, area] }
}

/** Replace the area with the same id. */
export function replaceArea(mask: AreaMask, area: Area): AreaMask {
  return { ...mask, areas: mask.areas.map((a) => (a.id === area.id ? area : a)) }
}

export function removeArea(mask: AreaMask, id: string): AreaMask {
  return { ...mask, areas: mask.areas.filter((a) => a.id !== id) }
}

/** What each shape is called in the UI. */
export const SHAPE_NAMES: Readonly<Record<AreaShapeKind, string>> = {
  box: 'Box',
  ellipse: 'Circle',
  freeform: 'Freeform',
}

/** A short name for each area, such as "Box 1" or "Freeform 2", numbered per shape in list order. */
export function areaNames(areas: readonly Area[]): Map<string, string> {
  const counts: Record<AreaShapeKind, number> = { box: 0, ellipse: 0, freeform: 0 }
  const names = new Map<string, string>()
  for (const a of areas) names.set(a.id, `${SHAPE_NAMES[a.shape.kind]} ${++counts[a.shape.kind]}`)
  return names
}

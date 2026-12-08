import { checkStop } from '../effects/ops/stop'
import { gaussianBlurPlane } from '../effects/ops/blur'
import { shapeBounds, type AreaMask, type AreaShape } from './geometry'

/**
 * Samples taken down each pixel row. Across the row, coverage is measured
 * exactly, so edges are anti-aliased in both directions.
 */
const SUBSAMPLES = 5

/** A shape in pixel units, able to list the spans it covers along a line. */
interface PixelShape {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
  /** Push [x0, x1, x0, x1, ...] for the parts of the horizontal line at `y` inside the shape. */
  spans(y: number, out: number[]): void
}

interface Edge {
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
}

function toPixels(shape: AreaShape, width: number, height: number): PixelShape {
  const b = shapeBounds(shape)
  const box = { left: b.x * width, right: (b.x + b.width) * width, top: b.y * height, bottom: (b.y + b.height) * height }
  switch (shape.kind) {
    case 'box':
      return {
        ...box,
        spans(y, out) {
          if (y >= box.top && y < box.bottom) out.push(box.left, box.right)
        },
      }
    case 'ellipse': {
      const cx = shape.cx * width
      const cy = shape.cy * height
      const rx = shape.rx * width
      const ry = shape.ry * height
      return {
        ...box,
        spans(y, out) {
          if (!(ry > 0)) return
          const t = (y - cy) / ry
          if (t <= -1 || t >= 1) return
          const half = rx * Math.sqrt(1 - t * t)
          out.push(cx - half, cx + half)
        },
      }
    }
    case 'freeform': {
      const pts = shape.points.map((p) => ({ x: p.x * width, y: p.y * height }))
      const edges: Edge[] = []
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]
        const c = pts[(i + 1) % pts.length]
        if (a.y !== c.y) edges.push({ x0: a.x, y0: a.y, x1: c.x, y1: c.y })
      }
      const crossings: { x: number; dir: number }[] = []
      return {
        ...box,
        spans(y, out) {
          crossings.length = 0
          for (const e of edges) {
            const down = e.y1 > e.y0
            const lo = down ? e.y0 : e.y1
            const hi = down ? e.y1 : e.y0
            if (y < lo || y >= hi) continue
            crossings.push({ x: e.x0 + ((y - e.y0) / (e.y1 - e.y0)) * (e.x1 - e.x0), dir: down ? 1 : -1 })
          }
          crossings.sort((p, q) => p.x - q.x)
          // Nonzero winding: a freehand loop that crosses itself is filled, not punched out.
          let winding = 0
          let start = 0
          for (const c of crossings) {
            const before = winding
            winding += c.dir
            if (before === 0 && winding !== 0) start = c.x
            else if (before !== 0 && winding === 0) out.push(start, c.x)
          }
        },
      }
    }
  }
}

/** Add `weight` times how much of each pixel the span [a, b) covers. */
function addSpan(row: Float32Array, a: number, b: number, weight: number): void {
  const width = row.length
  const x0 = Math.max(0, a)
  const x1 = Math.min(width, b)
  if (!(x1 > x0)) return
  const i0 = Math.floor(x0)
  const i1 = Math.floor(x1)
  if (i0 === i1) {
    row[i0] += (x1 - x0) * weight
    return
  }
  row[i0] += (i0 + 1 - x0) * weight
  for (let i = i0 + 1; i < i1; i++) row[i] += weight
  if (i1 < width) row[i1] += (x1 - i1) * weight
}

/**
 * Turn the areas into a coverage mask of `width` x `height`, one value per
 * pixel from 0 (not covered) to 1 (covered).
 *
 * How areas combine: the mask is everywhere any include area covers, or the
 * whole photo when there are no include areas, minus everywhere any exclude
 * area covers. Overlapping areas of one kind simply merge, and the order of
 * areas doesn't matter.
 *
 * `scale` is the size being rendered relative to the full photo (as in
 * RenderContext), so the soft edge, measured in full-resolution pixels, looks
 * the same in the preview and the export.
 *
 * Returns null when there are no areas: nothing is limited.
 */
export function renderAreaMask(mask: AreaMask, width: number, height: number, scale = 1): Float32Array | null {
  if (mask.areas.length === 0) return null
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new RangeError(`Invalid mask size ${width}x${height}`)
  }
  const shapes = mask.areas.map((a) => ({ exclude: a.mode === 'exclude', px: toPixels(a.shape, width, height) }))
  const anyInclude = shapes.some((s) => !s.exclude)
  const out = new Float32Array(width * height)
  const inc = new Float32Array(width)
  const exc = new Float32Array(width)
  const cov = new Float32Array(width)
  const spans: number[] = []
  const weight = 1 / SUBSAMPLES

  for (let y = 0; y < height; y++) {
    checkStop()
    inc.fill(0)
    exc.fill(0)
    for (const { exclude, px } of shapes) {
      if (px.bottom <= y || px.top >= y + 1) continue
      const xl = Math.max(0, Math.floor(px.left))
      const xr = Math.min(width, Math.ceil(px.right) + 1)
      if (xr <= xl) continue
      cov.fill(0, xl, xr)
      for (let s = 0; s < SUBSAMPLES; s++) {
        spans.length = 0
        px.spans(y + (s + 0.5) / SUBSAMPLES, spans)
        for (let i = 0; i < spans.length; i += 2) addSpan(cov, spans[i], spans[i + 1], weight)
      }
      const target = exclude ? exc : inc
      for (let x = xl; x < xr; x++) if (cov[x] > target[x]) target[x] = cov[x]
    }
    const row = y * width
    for (let x = 0; x < width; x++) {
      const base = anyInclude ? Math.min(1, inc[x]) : 1
      out[row + x] = base * (1 - Math.min(1, exc[x]))
    }
  }

  // The soft edge fades over roughly `softness` pixels: about two standard deviations each side.
  const sigma = (mask.softness * scale) / 4
  return gaussianBlurPlane(out, width, height, sigma)
}

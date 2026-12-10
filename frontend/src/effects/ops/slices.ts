import { createPixelBuffer, type PixelBuffer } from '../../engine/pixels'
import { hashNoise } from './halftone'
import { checkStop } from './stop'

/**
 * Slice displacement: thin strips of the photo copied and moved along their
 * length. Everything here works on horizontal strips; vertical strips are
 * done by transposing the photo first (see `transposePixels`).
 */

/** Which way strips move along their length. */
export type SliceDirection = 'forward' | 'back' | 'both'

/** `shift` moves each strip; `smear` drags its pixels out into a streak. */
export type SliceMode = 'shift' | 'smear'

/** One strip, in units that are the same at every preview size. */
export interface Slice {
  /** Middle of the strip across the photo, 0 (top) to 1 (bottom). */
  readonly center: number
  /** Height of the strip, in full-resolution pixels. */
  readonly thickness: number
  /** How far it moves along its length, in full-resolution pixels. Negative moves back (left). */
  readonly offset: number
  /** Red and blue move this far apart from green, in full-resolution pixels. */
  readonly split: number
  /**
   * Smear without source areas: where along the strip (0 to 1) the streak
   * starts. Everything before it, in the direction of travel, is treated as
   * the source.
   */
  readonly cut: number
}

export interface SlicePlanOptions {
  readonly count: number
  /** Typical thickness, in full-resolution pixels. */
  readonly thickness: number
  /** 0..1: how much thicknesses differ from the typical one. */
  readonly variation: number
  /** Smallest and largest move, in full-resolution pixels. */
  readonly minOffset: number
  readonly maxOffset: number
  readonly direction: SliceDirection
  /** 0..1: share of strips that gather in bands instead of spreading out. */
  readonly clustering: number
  /** Largest red/blue split, in full-resolution pixels. */
  readonly channelSplit: number
  readonly seed: number
  /**
   * How much source there is on each row across the photo, top to bottom, at
   * any resolution. Strips are placed in proportion to it. Null spreads them
   * evenly.
   */
  readonly rowWeights: Float64Array | null
}

/** Thinnest strip, in full-resolution pixels. */
const MIN_THICKNESS = 1
/** Strips per band when clustering. */
const SLICES_PER_CLUSTER = 6
/** How far strips in a band spread, as a share of the source rows. */
const CLUSTER_SPREAD = 0.06

/** Separate random streams for each property, so one setting doesn't reshuffle the others. */
const Stream = {
  Position: 1,
  Clustered: 2,
  ClusterPick: 3,
  ClusterJitter: 4,
  Thickness: 5,
  Offset: 6,
  Sign: 7,
  Split: 8,
  Cut: 9,
  ClusterCenter: 10,
} as const
type Stream = (typeof Stream)[keyof typeof Stream]

/**
 * Where the strips go. Strip `i` always uses the same random numbers for a
 * seed, so changing the count adds or removes strips without moving the
 * others, and the preview and export get the same strips.
 */
export function planSlices(o: SlicePlanOptions): Slice[] {
  const count = Math.max(0, Math.round(o.count))
  const toCenter = rowPicker(o.rowWeights)
  if (!toCenter || count === 0) return []
  const rand = (i: number, stream: Stream) => hashNoise(i, stream, o.seed)
  const lo = Math.max(0, Math.min(o.minOffset, o.maxOffset))
  const hi = Math.max(0, o.minOffset, o.maxOffset)
  const clusters = Math.max(1, Math.ceil(count / SLICES_PER_CLUSTER))
  const slices: Slice[] = []
  for (let i = 0; i < count; i++) {
    let u = rand(i, Stream.Position)
    if (rand(i, Stream.Clustered) < o.clustering) {
      const band = Math.floor(rand(i, Stream.ClusterPick) * clusters)
      u = clamp01(rand(band, Stream.ClusterCenter) + (rand(i, Stream.ClusterJitter) - 0.5) * CLUSTER_SPREAD)
    }
    const spread = 1 + o.variation * (2 * rand(i, Stream.Thickness) - 1)
    const distance = lo + (hi - lo) * rand(i, Stream.Offset)
    const sign = o.direction === 'forward' ? 1 : o.direction === 'back' ? -1 : rand(i, Stream.Sign) < 0.5 ? -1 : 1
    slices.push({
      center: toCenter(u),
      thickness: Math.max(MIN_THICKNESS, o.thickness * spread),
      offset: sign * distance,
      split: o.channelSplit * (0.35 + 0.65 * rand(i, Stream.Split)),
      cut: 0.2 + 0.6 * rand(i, Stream.Cut),
    })
  }
  return slices
}

/**
 * Turns a uniform 0..1 value into a position across the photo (0..1), placed
 * in proportion to `weights`. Null weights map values to themselves. Returns
 * null when there is no source at all.
 */
function rowPicker(weights: Float64Array | null): ((u: number) => number) | null {
  if (!weights) return (u) => u
  const n = weights.length
  const cumulative = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) cumulative[i + 1] = cumulative[i] + Math.max(0, weights[i])
  const total = cumulative[n]
  if (!(total > 0)) return null
  return (u) => {
    const target = u * total
    // First row whose running total reaches the target.
    let a = 0
    let b = n
    while (a < b) {
      const mid = (a + b) >> 1
      if (cumulative[mid + 1] < target) a = mid + 1
      else b = mid
    }
    const row = Math.min(a, n - 1)
    const w = cumulative[row + 1] - cumulative[row]
    const within = w > 0 ? (target - cumulative[row]) / w : 0.5
    return (row + clamp01(within)) / n
  }
}

/** Source on each row of a mask (or null for no mask). */
export function maskRowWeights(mask: Float32Array | undefined, width: number, height: number): Float64Array | null {
  if (!mask) return null
  const rows = new Float64Array(height)
  for (let y = 0; y < height; y++) {
    let sum = 0
    const start = y * width
    for (let x = 0; x < width; x++) sum += mask[start + x]
    rows[y] = sum
  }
  return rows
}

export interface SliceRenderOptions {
  readonly mode: SliceMode
  /** Smear only: 0..1, how much the streak fades out towards its end. */
  readonly trailFade: number
  /** Preview size relative to the full photo. */
  readonly scale: number
}

/**
 * Draws the strips onto a transparent layer the size of `input`. Strips use
 * full rows: `mask` (one value per pixel, or none for the whole photo) says
 * which pixels of a row are source. Strip edges across the row are
 * anti-aliased by how much of each pixel row they cover.
 */
export function renderSlices(
  input: PixelBuffer,
  mask: Float32Array | undefined,
  slices: readonly Slice[],
  options: SliceRenderOptions,
): PixelBuffer {
  const { width, height, data: src } = input
  const out = createPixelBuffer(width, height)
  const rowP = new Float32Array(width * 4)
  const weights = new Float32Array(width)
  for (const slice of slices) {
    checkStop()
    const thick = slice.thickness * options.scale
    const mid = slice.center * height
    const top = mid - thick / 2
    const bottom = mid + thick / 2
    const offset = slice.offset * options.scale
    const split = slice.split * options.scale
    const cutX = slice.cut * width
    for (let y = Math.max(0, Math.floor(top)); y < Math.min(height, Math.ceil(bottom)); y++) {
      const cover = Math.min(bottom, y + 1) - Math.max(top, y)
      if (cover <= 0) continue
      const rowStart = y * width
      for (let x = 0; x < width; x++) {
        weights[x] = mask ? mask[rowStart + x] : offset >= 0 ? (x < cutX ? 1 : 0) : x >= cutX ? 1 : 0
      }
      if (options.mode === 'shift') shiftRow(src, rowStart, width, mask ? weights : null, offset, rowP)
      else smearRow(src, rowStart, width, weights, offset, options.trailFade, rowP)
      blendRow(out.data, rowStart, width, rowP, split, Math.min(1, cover))
    }
  }
  return out
}

/** Premultiplied row: the source row moved by `offset`, sampled between pixels. */
function shiftRow(
  src: Uint8ClampedArray,
  rowStart: number,
  width: number,
  weights: Float32Array | null,
  offset: number,
  rowP: Float32Array,
): void {
  const base = Math.floor(offset)
  const f = offset - base
  for (let x = 0; x < width; x++) {
    // Output x shows source x - offset: a blend of source pixels x - base - 1 and x - base.
    const a = x - base - 1
    const b = x - base
    const wa = a >= 0 && a < width ? f * (weights ? weights[a] : 1) : 0
    const wb = b >= 0 && b < width ? (1 - f) * (weights ? weights[b] : 1) : 0
    const o = x * 4
    let r = 0
    let g = 0
    let bl = 0
    if (wa > 0) {
      const i = (rowStart + a) * 4
      r += src[i] * wa
      g += src[i + 1] * wa
      bl += src[i + 2] * wa
    }
    if (wb > 0) {
      const i = (rowStart + b) * 4
      r += src[i] * wb
      g += src[i + 1] * wb
      bl += src[i + 2] * wb
    }
    rowP[o] = r
    rowP[o + 1] = g
    rowP[o + 2] = bl
    rowP[o + 3] = wa + wb
  }
}

/**
 * Premultiplied row: each source pixel (weight at least half) dragged up to
 * `|offset|` pixels in the direction of travel, fading by `fade` towards the
 * far end. Source pixels themselves stay where they are.
 */
function smearRow(
  src: Uint8ClampedArray,
  rowStart: number,
  width: number,
  weights: Float32Array,
  offset: number,
  fade: number,
  rowP: Float32Array,
): void {
  const step = offset >= 0 ? 1 : -1
  const length = Math.abs(offset)
  let carry = -1
  for (let k = 0; k < width; k++) {
    const x = step > 0 ? k : width - 1 - k
    const w = weights[x]
    if (w >= 0.5) carry = x
    let trail = 0
    if (carry >= 0) {
      const d = Math.abs(x - carry)
      if (d <= length) trail = (length > 0 ? 1 - (fade * d) / length : 1) * Math.min(1, length - d + 1)
    }
    const o = x * 4
    const from = (rowStart + (w >= trail ? x : carry)) * 4
    const alpha = Math.max(w, trail)
    rowP[o] = src[from] * alpha
    rowP[o + 1] = src[from + 1] * alpha
    rowP[o + 2] = src[from + 2] * alpha
    rowP[o + 3] = alpha
  }
}

/** One channel of a premultiplied row at a position between pixels. 0 outside the row. */
function sampleRow(rowP: Float32Array, width: number, pos: number, channel: number): number {
  const base = Math.floor(pos)
  const f = pos - base
  const a = base >= 0 && base < width ? rowP[base * 4 + channel] : 0
  const b = base + 1 >= 0 && base + 1 < width ? rowP[(base + 1) * 4 + channel] : 0
  return a * (1 - f) + b * f
}

/**
 * Lays a premultiplied row over the layer, red `split` pixels ahead of green
 * and blue the same behind, scaled by how much of the pixel row the strip
 * covers. Later strips go on top of earlier ones.
 */
function blendRow(
  out: Uint8ClampedArray,
  rowStart: number,
  width: number,
  rowP: Float32Array,
  split: number,
  cover: number,
): void {
  for (let x = 0; x < width; x++) {
    let r: number
    let g: number
    let b: number
    let a: number
    if (split === 0) {
      const o = x * 4
      r = rowP[o]
      g = rowP[o + 1]
      b = rowP[o + 2]
      a = rowP[o + 3]
    } else {
      r = sampleRow(rowP, width, x - split, 0)
      g = rowP[x * 4 + 1]
      b = sampleRow(rowP, width, x + split, 2)
      a = Math.max(sampleRow(rowP, width, x - split, 3), rowP[x * 4 + 3], sampleRow(rowP, width, x + split, 3))
    }
    if (!(a > 0)) continue
    const alpha = Math.min(1, a) * cover
    const i = (rowStart + x) * 4
    const under = out[i + 3] / 255
    const total = alpha + under * (1 - alpha)
    // Straight-alpha "over": the strip's color, then what was already there.
    const keep = (under * (1 - alpha)) / total
    const put = alpha / total
    out[i] = (r / a) * put + out[i] * keep
    out[i + 1] = (g / a) * put + out[i + 1] * keep
    out[i + 2] = (b / a) * put + out[i + 2] * keep
    out[i + 3] = total * 255
  }
}

/** The photo flipped across its diagonal: columns become rows. */
export function transposePixels(input: PixelBuffer): PixelBuffer {
  const { width, height, data } = input
  const out = createPixelBuffer(height, width)
  const o32 = new Uint32Array(out.data.buffer)
  const i32 = new Uint32Array(data.buffer, data.byteOffset, width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) o32[x * height + y] = i32[y * width + x]
  }
  return out
}

/** A mask flipped across its diagonal, to match `transposePixels`. */
export function transposeMask(mask: Float32Array, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) out[x * height + y] = mask[y * width + x]
  }
  return out
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

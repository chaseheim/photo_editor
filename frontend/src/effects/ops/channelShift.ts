import { createPixelBuffer, type PixelBuffer } from '../../engine/pixels'
import { gaussianBlurPlane } from './blur'
import { luminance } from './edges'
import { checkStop } from './stop'

/**
 * One sample of a color channel: where along the shift it is taken from
 * (`offset`, in units of the shift distance, so +1 is one full shift forward
 * and -1 one full shift back) and how much it counts.
 */
export interface ChannelTap {
  readonly offset: number
  readonly weight: number
}

/** Samples for the red, green and blue channels. Weights per channel add up to 1. */
export type ChannelTaps = readonly [readonly ChannelTap[], readonly ChannelTap[], readonly ChannelTap[]]

const at = (offset: number): ChannelTap[] => [{ offset, weight: 1 }]

/** Which colors split apart in Chromatic Aberration. */
export type Fringe = 'red-cyan' | 'green-magenta' | 'red-blue' | 'rgb'

/** Most samples per channel for the RGB prism smear. */
export const MAX_PRISM_SAMPLES = 15

/**
 * Taps for a fringe style. The two (or three) color groups end up a full
 * `2 * shift` apart, centred on the photo so it doesn't drift as a whole.
 * `rgb` smears each channel across the whole split like a prism: red is
 * strongest at one end, green in the middle and blue at the other end, using
 * `samples` evenly spaced samples (odd, at least 3).
 */
export function fringeTaps(fringe: Fringe, samples = 3): ChannelTaps {
  switch (fringe) {
    case 'red-cyan':
      return [at(1), at(-1), at(-1)]
    case 'green-magenta':
      return [at(-1), at(1), at(-1)]
    case 'red-blue':
      return [at(1), at(0), at(-1)]
    case 'rgb':
      return prismTaps(samples)
  }
}

/** Prism taps: tent-shaped weights for red (+1), green (0) and blue (-1). */
export function prismTaps(samples: number): ChannelTaps {
  let n = Math.max(3, Math.min(MAX_PRISM_SAMPLES, Math.round(samples)))
  if (n % 2 === 0) n++
  const r: ChannelTap[] = []
  const g: ChannelTap[] = []
  const b: ChannelTap[] = []
  for (let j = 0; j < n; j++) {
    const t = -1 + (2 * j) / (n - 1)
    const wr = Math.max(0, t)
    const wg = Math.max(0, 1 - Math.abs(t))
    const wb = Math.max(0, -t)
    if (wr > 0) r.push({ offset: t, weight: wr })
    if (wg > 0) g.push({ offset: t, weight: wg })
    if (wb > 0) b.push({ offset: t, weight: wb })
  }
  return [normalize(r), normalize(g), normalize(b)]
}

function normalize(taps: ChannelTap[]): ChannelTap[] {
  const total = taps.reduce((sum, t) => sum + t.weight, 0)
  return taps.map((t) => ({ offset: t.offset, weight: t.weight / total }))
}

/** Prism sample count for a shift, so samples sit about 2 px apart. */
export function prismSamplesFor(shift: number): number {
  return Math.ceil(Math.abs(shift)) + 1
}

/**
 * How far and which way the channels move at each pixel, for an offset of 1.
 * `uniform` moves every pixel the same; `radial` points away from the
 * centre, scaled by a per-pixel weight (0 = untouched).
 */
export type ShiftField =
  | { readonly kind: 'uniform'; readonly dx: number; readonly dy: number }
  | {
      readonly kind: 'radial'
      /** Shift in pixels where the weight is 1. */
      readonly shift: number
      readonly taper: EllipseTaper
    }

/**
 * Strength of a radial effect around an invisible protected ellipse with the
 * photo's aspect ratio. 0 inside the ellipse, rising along a smooth curve to
 * 1, which it reaches at the photo's corners when falloff is 1, or sooner
 * past the ellipse when falloff is smaller.
 */
export class EllipseTaper {
  readonly cx: number
  readonly cy: number
  private readonly invRx: number
  private readonly invRy: number
  private readonly protect: number
  private readonly invRamp: number

  /**
   * @param protect size of the protected ellipse, 0..1; 1 touches the photo's edges.
   * @param falloff share of the distance from the ellipse to the corners over
   *   which the strength rises, 0..1 (exclusive of 0).
   */
  constructor(width: number, height: number, protect: number, falloff: number) {
    this.cx = (width - 1) / 2
    this.cy = (height - 1) / 2
    this.invRx = 2 / Math.max(1, width)
    this.invRy = 2 / Math.max(1, height)
    this.protect = Math.min(1, Math.max(0, protect))
    const ramp = (Math.SQRT2 - this.protect) * Math.min(1, Math.max(0.01, falloff))
    this.invRamp = 1 / ramp
  }

  /** Weight at pixel (x, y), 0..1. */
  weightAt(x: number, y: number): number {
    const ex = (x - this.cx) * this.invRx
    const ey = (y - this.cy) * this.invRy
    const e = Math.sqrt(ex * ex + ey * ey)
    const t = (e - this.protect) * this.invRamp
    if (t <= 0) return 0
    if (t >= 1) return 1
    return t * t * (3 - 2 * t)
  }

  /** Weights for every pixel, row by row. */
  weights(width: number, height: number): Float32Array {
    const out = new Float32Array(width * height)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) out[y * width + x] = this.weightAt(x, y)
    }
    return out
  }
}

/**
 * Per-pixel highlight weight from brightness: 0 below the threshold, 1 above
 * it, with a short smooth step so the cutoff doesn't band.
 */
export function highlightMask(input: PixelBuffer, threshold: number, softness = 0.05): Float32Array {
  const lum = luminance(input)
  const lo = threshold - softness
  const span = 2 * softness
  for (let p = 0; p < lum.length; p++) {
    const t = Math.min(1, Math.max(0, (lum[p] - lo) / span))
    lum[p] = t * t * (3 - 2 * t)
  }
  return lum
}

export interface ShiftOptions {
  readonly taps: ChannelTaps
  readonly field: ShiftField
  /** When given, only pixels with weight > 0 here throw shifted color. */
  readonly highlights?: Float32Array
  /** Gaussian sigma (in pixels) for blurring only the colored fringes. */
  readonly fringeBlur?: number
}

/** Bilinear sample of one channel (or a plane with stride 1), edges repeated. */
function sample(src: ArrayLike<number>, width: number, height: number, x: number, y: number, stride: number, c: number): number {
  const fx = Math.min(width - 1, Math.max(0, x))
  const fy = Math.min(height - 1, Math.max(0, y))
  const x0 = Math.floor(fx)
  const y0 = Math.floor(fy)
  const x1 = Math.min(width - 1, x0 + 1)
  const y1 = Math.min(height - 1, y0 + 1)
  const tx = fx - x0
  const ty = fy - y0
  const r0 = y0 * width
  const r1 = y1 * width
  const a = src[(r0 + x0) * stride + c]
  const b = src[(r0 + x1) * stride + c]
  const d = src[(r1 + x0) * stride + c]
  const e = src[(r1 + x1) * stride + c]
  const top = a + (b - a) * tx
  const bottom = d + (e - d) * tx
  return top + (bottom - top) * ty
}

/**
 * Move the red, green and blue channels apart. Each channel is the weighted
 * average of its taps, each read from the photo `offset` shifts away along
 * the field. With `highlights`, a tap only brings in shifted color where the
 * spot it reads from is bright, so dark areas keep their own color. With
 * `fringeBlur`, the change from the photo (the fringes) is blurred, leaving
 * the photo itself sharp. Alpha is kept. Returns a new buffer.
 */
export function shiftChannels(input: PixelBuffer, options: ShiftOptions): PixelBuffer {
  const { width, height } = input
  const src = input.data
  const { taps, field, highlights } = options
  if (highlights && highlights.length !== width * height) throw new RangeError('Highlight mask size does not match the image')

  const shifted = new Float32Array(width * height * 3)
  for (let y = 0; y < height; y++) {
    checkStop()
    for (let x = 0; x < width; x++) {
      let dx: number
      let dy: number
      if (field.kind === 'uniform') {
        dx = field.dx
        dy = field.dy
      } else {
        const w = field.taper.weightAt(x, y)
        const vx = x - field.taper.cx
        const vy = y - field.taper.cy
        const len = Math.sqrt(vx * vx + vy * vy)
        const k = len > 0 ? (field.shift * w) / len : 0
        dx = vx * k
        dy = vy * k
      }
      const p = y * width + x
      for (let c = 0; c < 3; c++) {
        const own = src[p * 4 + c]
        let v = 0
        for (const tap of taps[c]) {
          // Reading from behind makes the color appear moved forward.
          const sx = x - tap.offset * dx
          const sy = y - tap.offset * dy
          let s = tap.offset === 0 ? own : sample(src, width, height, sx, sy, 4, c)
          if (highlights && tap.offset !== 0) {
            const h = sample(highlights, width, height, sx, sy, 1, 0)
            s = own + (s - own) * h
          }
          v += s * tap.weight
        }
        shifted[p * 3 + c] = v
      }
    }
  }

  const fringeBlur = options.fringeBlur ?? 0
  const out = createPixelBuffer(width, height)
  const dst = out.data
  if (fringeBlur >= 0.5) {
    for (let c = 0; c < 3; c++) {
      const diff = new Float32Array(width * height)
      for (let p = 0; p < diff.length; p++) diff[p] = shifted[p * 3 + c] - src[p * 4 + c]
      const blurred = gaussianBlurPlane(diff, width, height, fringeBlur)
      for (let p = 0; p < diff.length; p++) dst[p * 4 + c] = src[p * 4 + c] + blurred[p]
    }
  } else {
    for (let p = 0; p < width * height; p++) {
      dst[p * 4] = shifted[p * 3]
      dst[p * 4 + 1] = shifted[p * 3 + 1]
      dst[p * 4 + 2] = shifted[p * 3 + 2]
    }
  }
  for (let p = 0; p < width * height; p++) dst[p * 4 + 3] = src[p * 4 + 3]
  return out
}

import { checkStop } from './stop'

/**
 * Anti-aliasing for hard-edged masks: lines or shapes stored as one coverage
 * value per pixel, 0 (empty) to 1 (fully covered), such as Canny edges. Hard
 * masks snap to the pixel grid, so diagonals and curves come out as
 * staircases. These helpers turn them into smooth lines with soft rims.
 *
 * Work in output pixels: jaggies are a per-pixel artefact, so the same amount
 * looks the same on the downscaled preview and the full-size export.
 */

/** Smallest and largest blur used, in pixels, for amounts 0+ and 1. */
const MIN_SIGMA = 0.35
const MAX_SIGMA = 0.85

/**
 * Error function, Abramowitz and Stegun 7.1.26 (error below 1.5e-7). Math has
 * no erf of its own.
 */
export function erf(x: number): number {
  const sign = x < 0 ? -1 : 1
  const a = Math.abs(x)
  const t = 1 / (1 + 0.3275911 * a)
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))))
  return sign * (1 - poly * Math.exp(-a * a))
}

/**
 * Weights of a 1D Gaussian with standard deviation `sigma`, each one the
 * Gaussian integrated over its whole pixel rather than sampled at its centre.
 * Integrating keeps small blurs (under a pixel) accurate, which the box-blur
 * helper in blur.ts can't do. The weights sum to 1; the middle one is the
 * centre pixel.
 */
export function gaussianKernel(sigma: number): Float32Array {
  const r = Math.max(1, Math.ceil(3 * sigma))
  const k = new Float32Array(2 * r + 1)
  const s = sigma * Math.SQRT2
  let sum = 0
  for (let i = -r; i <= r; i++) {
    const w = (erf((i + 0.5) / s) - erf((i - 0.5) / s)) / 2
    k[i + r] = w
    sum += w
  }
  for (let i = 0; i < k.length; i++) k[i] /= sum
  return k
}

/** Brightest value a one-pixel-wide straight line keeps after a blur of `sigma`. */
function linePeak(sigma: number): number {
  return erf(0.5 / (sigma * Math.SQRT2))
}

/**
 * Separable blur of single-channel data with a small kernel. Pixels past the
 * edge repeat the edge pixel. Writes into `dst`, using `tmp` as scratch.
 */
function blurInto(src: Float32Array, tmp: Float32Array, dst: Float32Array, width: number, height: number, k: Float32Array) {
  const r = (k.length - 1) / 2
  for (let y = 0; y < height; y++) {
    checkStop()
    const row = y * width
    for (let x = 0; x < width; x++) tmp[row + x] = 0
    // Masks are mostly empty, so spread each lit pixel instead of gathering
    // every pixel's neighbours: empty pixels then cost nothing.
    // The kernel is symmetric, so spreading to x + i equals gathering from
    // x - i there.
    for (let x = 0; x < width; x++) {
      const v = src[row + x]
      if (v === 0) continue
      const from = Math.max(-r, -x)
      const to = Math.min(r, width - 1 - x)
      for (let i = from; i <= to; i++) tmp[row + x + i] += k[i + r] * v
    }
    // Within r of the ends, gather instead so edge pixels repeat outward.
    for (let x = 0; x < width; x++) {
      if (x === r && width - r > r) x = width - r
      let s = 0
      for (let i = -r; i <= r; i++) {
        const xx = x + i < 0 ? 0 : x + i >= width ? width - 1 : x + i
        s += k[i + r] * src[row + xx]
      }
      tmp[row + x] = s
    }
  }
  for (let y = 0; y < height; y++) {
    checkStop()
    const row = y * width
    for (let x = 0; x < width; x++) dst[row + x] = 0
    for (let i = -r; i <= r; i++) {
      const yy = y + i < 0 ? 0 : y + i >= height ? height - 1 : y + i
      const w = k[i + r]
      const from = yy * width
      for (let x = 0; x < width; x++) dst[row + x] += w * tmp[from + x]
    }
  }
}

/**
 * Smooth the jagged edges of a hard mask. `amount` runs from 0 (returns the
 * mask unchanged) to 1 (smoothest, slightly softer and wider lines).
 *
 * How it works: a small Gaussian blur turns the pixel staircase into a smooth
 * ridge. Dividing each pixel by the brightest value around it lifts the
 * ridge's top back to full strength, so thin lines keep their brightness at
 * every angle instead of fading the way a plain blur would. A smoothstep then
 * firms up the rim.
 *
 * Meant for masks that are mostly 0 or 1. Soft masks with large areas of
 * in-between values come out brighter, so don't pass those.
 *
 * Does not modify `mask`. Returns a new array, or `mask` itself when there
 * is nothing to do (amount 0).
 */
export function antialiasMask(mask: Float32Array, width: number, height: number, amount: number): Float32Array {
  const a = Math.min(1, Math.max(0, amount))
  if (a === 0) return mask
  const sigma = MIN_SIGMA + (MAX_SIGMA - MIN_SIGMA) * a
  const out = new Float32Array(mask.length)
  const tmp = new Float32Array(mask.length)
  blurInto(mask, tmp, out, width, height, gaussianKernel(sigma))

  // Largest value in each pixel's row of three, into tmp.
  for (let y = 0; y < height; y++) {
    checkStop()
    const row = y * width
    for (let x = 0; x < width; x++) {
      const p = row + x
      const l = x > 0 ? out[p - 1] : out[p]
      const r = x < width - 1 ? out[p + 1] : out[p]
      tmp[p] = Math.max(l, out[p], r)
    }
  }

  // Divide by the 3x3 maximum. The floor keeps faint blur tails from being
  // lifted into a glow: anything under half a thin line's peak stays dim.
  const floor = 0.5 * linePeak(sigma)
  for (let y = 0; y < height; y++) {
    checkStop()
    const row = y * width
    const up = y > 0 ? row - width : row
    const down = y < height - 1 ? row + width : row
    for (let x = 0; x < width; x++) {
      const p = row + x
      const v = out[p]
      if (v === 0) continue
      const m = Math.max(tmp[up + x], tmp[p], tmp[down + x], floor)
      const c = Math.min(1, v / m)
      out[p] = c * c * (3 - 2 * c)
    }
  }
  return out
}

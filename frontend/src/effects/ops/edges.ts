import type { PixelBuffer } from '../../engine/pixels'
import { checkStop } from './stop'

/**
 * Brightness of each pixel from 0 to 1 (Rec. 601 weights), multiplied by
 * alpha so transparent areas count as dark.
 */
export function luminance(input: PixelBuffer): Float32Array {
  const src = input.data
  const out = new Float32Array(input.width * input.height)
  for (let p = 0, i = 0; p < out.length; p++, i += 4) {
    out[p] = ((0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2]) / 255) * (src[i + 3] / 255)
  }
  return out
}

export interface Gradient {
  readonly gx: Float32Array
  readonly gy: Float32Array
  /**
   * Gradient strength, scaled so a hard black-to-white step reads 1. A
   * diagonal step can read up to about 1.41.
   */
  readonly magnitude: Float32Array
}

/** Sobel gradient of a single-channel image. Edge pixels repeat at borders. */
export function sobel(lum: Float32Array, width: number, height: number): Gradient {
  const n = width * height
  const gx = new Float32Array(n)
  const gy = new Float32Array(n)
  const magnitude = new Float32Array(n)
  for (let y = 0; y < height; y++) {
    checkStop()
    const up = Math.max(0, y - 1) * width
    const row = y * width
    const down = Math.min(height - 1, y + 1) * width
    for (let x = 0; x < width; x++) {
      const l = Math.max(0, x - 1)
      const r = Math.min(width - 1, x + 1)
      const tl = lum[up + l]
      const t = lum[up + x]
      const tr = lum[up + r]
      const ml = lum[row + l]
      const mr = lum[row + r]
      const bl = lum[down + l]
      const b = lum[down + x]
      const br = lum[down + r]
      // A full step gives 4 on the kernel; divide so it reads 1.
      const dx = (tr + 2 * mr + br - tl - 2 * ml - bl) / 4
      const dy = (bl + 2 * b + br - tl - 2 * t - tr) / 4
      const p = row + x
      gx[p] = dx
      gy[p] = dy
      magnitude[p] = Math.sqrt(dx * dx + dy * dy)
    }
  }
  return { gx, gy, magnitude }
}

/**
 * Rescale gradient strength in place so 1 means "a strong edge in this
 * photo": the 95th percentile of pixels that have any noticeable edge (above
 * 5% of the strongest). Thresholds then behave the same on low- and
 * high-contrast photos, and on the downscaled preview and the full-size
 * export, whose raw gradients differ because blur spans different pixel
 * counts.
 */
export function normalizeMagnitude(magnitude: Float32Array): void {
  let max = 0
  for (let p = 0; p < magnitude.length; p++) if (magnitude[p] > max) max = magnitude[p]
  if (max === 0) return
  const BINS = 1024
  const floor = max * 0.05
  const hist = new Uint32Array(BINS)
  let count = 0
  for (let p = 0; p < magnitude.length; p++) {
    const m = magnitude[p]
    if (m <= floor) continue
    hist[Math.min(BINS - 1, Math.floor((m / max) * BINS))]++
    count++
  }
  let target = Math.ceil(count * 0.95)
  let ref = max
  for (let b = 0; b < BINS; b++) {
    target -= hist[b]
    if (target <= 0) {
      ref = ((b + 1) / BINS) * max
      break
    }
  }
  const k = 1 / ref
  for (let p = 0; p < magnitude.length; p++) magnitude[p] *= k
}

/**
 * Canny edges from a gradient: thin each edge to one pixel (non-maximum
 * suppression), keep pixels above `high`, and extend them along connected
 * pixels above `low` (hysteresis). Returns 1 for edge pixels, else 0.
 */
export function canny(grad: Gradient, width: number, height: number, low: number, high: number): Uint8Array {
  const { gx, gy, magnitude } = grad
  const n = width * height
  const thin = new Float32Array(n)
  // tan(22.5°) and tan(67.5°): boundaries between the four directions.
  const T1 = 0.41421356
  const T2 = 2.41421356
  for (let y = 1; y < height - 1; y++) {
    checkStop()
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x
      const m = magnitude[p]
      if (m === 0) continue
      const ax = Math.abs(gx[p])
      const ay = Math.abs(gy[p])
      let a: number
      let b: number
      if (ay <= ax * T1) {
        a = magnitude[p - 1]
        b = magnitude[p + 1]
      } else if (ay >= ax * T2) {
        a = magnitude[p - width]
        b = magnitude[p + width]
      } else if (gx[p] * gy[p] > 0) {
        a = magnitude[p - width - 1]
        b = magnitude[p + width + 1]
      } else {
        a = magnitude[p - width + 1]
        b = magnitude[p + width - 1]
      }
      // Ties go to one side so flat-topped ridges stay one pixel wide.
      if (m > a && m >= b) thin[p] = m
    }
  }

  const edges = new Uint8Array(n)
  const stack = new Int32Array(n)
  let top = 0
  for (let p = 0; p < n; p++) {
    if (thin[p] >= high && edges[p] === 0) {
      edges[p] = 1
      stack[top++] = p
    }
  }
  while (top > 0) {
    const p = stack[--top]
    const x = p % width
    const y = (p - x) / width
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy
      if (ny < 0 || ny >= height) continue
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx
        if (nx < 0 || nx >= width) continue
        const q = ny * width + nx
        if (edges[q] === 0 && thin[q] >= low) {
          edges[q] = 1
          stack[top++] = q
        }
      }
    }
  }
  return edges
}

/** Sliding maximum over a window of 2r+1 along one direction (van Herk / Gil-Werman). */
function maxPass(src: Float32Array, dst: Float32Array, len: number, lines: number, stride: number, lineStep: number, r: number) {
  const w = 2 * r + 1
  const padded = len + 2 * r
  const g = new Float32Array(padded)
  const h = new Float32Array(padded)
  const at = (base: number, i: number) => {
    const k = i - r
    return k < 0 || k >= len ? 0 : src[base + k * stride]
  }
  for (let line = 0; line < lines; line++) {
    checkStop()
    const base = line * lineStep
    for (let start = 0; start < padded; start += w) {
      const end = Math.min(start + w, padded)
      g[start] = at(base, start)
      for (let i = start + 1; i < end; i++) g[i] = Math.max(g[i - 1], at(base, i))
      h[end - 1] = at(base, end - 1)
      for (let i = end - 2; i >= start; i--) h[i] = Math.max(h[i + 1], at(base, i))
    }
    for (let i = 0; i < len; i++) dst[base + i * stride] = Math.max(h[i], g[i + w - 1])
  }
}

/**
 * Thicken lines: each pixel takes the largest value within `r` pixels
 * (a square window). Cost does not grow with `r`.
 */
export function dilate(values: Float32Array, width: number, height: number, r: number): Float32Array {
  if (r < 1) return values
  const tmp = new Float32Array(values.length)
  const out = new Float32Array(values.length)
  maxPass(values, tmp, width, height, 1, width, r)
  maxPass(tmp, out, height, width, width, 1, r)
  return out
}

/**
 * Thicken 1-pixel lines to `lineWidth` pixels, which need not be a whole
 * number. A window can only grow a line by whole pixels on both sides
 * (1, 3, 5... wide), so the whole part of the radius is dilated at full
 * strength and the leftover fraction becomes one more ring at that fraction
 * of the strength. Width 2 is then a full centre pixel plus half-strength
 * sides, and small changes in width always show, even on a downscaled
 * preview where a setting maps to a fraction of a pixel.
 */
export function dilateToWidth(values: Float32Array, width: number, height: number, lineWidth: number): Float32Array {
  const r = Math.max(0, (lineWidth - 1) / 2)
  const whole = Math.floor(r)
  const frac = r - whole
  const core = dilate(values, width, height, whole)
  if (frac < 1e-3) return core
  const ring = dilate(values, width, height, whole + 1)
  const out = core === values ? new Float32Array(values) : core
  for (let p = 0; p < out.length; p++) out[p] = Math.max(out[p], frac * ring[p])
  return out
}

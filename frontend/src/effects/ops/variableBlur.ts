import { createPixelBuffer, type PixelBuffer } from '../../engine/pixels'
import { checkStop } from './stop'

/** Box passes per direction. Three boxes in a row are close to a Gaussian. */
const PASSES = 3

/**
 * Half-width of each of three equal box blurs that together approximate a
 * Gaussian with standard deviation `sigma`. Not rounded: the box sums below
 * take fractional radii, so the blur strength changes smoothly.
 */
export function boxRadiusForSigma(sigma: number): number {
  if (!(sigma > 0)) return 0
  // Variance of a box of width w is (w^2 - 1) / 12; three of them add up.
  const width = Math.sqrt((12 * sigma * sigma) / PASSES + 1)
  return (width - 1) / 2
}

/**
 * One horizontal box pass over 4-channel float rows, where every pixel has
 * its own (fractional) radius from `radii`. Uses a prefix sum per row, so the
 * cost doesn't depend on the radius. Pixels past the edge repeat the edge.
 */
function variableBoxRows(
  src: Float32Array,
  dst: Float32Array,
  radii: Float32Array,
  width: number,
  height: number,
): void {
  // prefix[k * 4 + c] = sum of channel c over pixels 0 .. k-1.
  const prefix = new Float64Array((width + 1) * 4)
  for (let y = 0; y < height; y++) {
    checkStop()
    const row = y * width * 4
    for (let c = 0; c < 4; c++) prefix[c] = 0
    for (let x = 0; x < width; x++) {
      const p = (x + 1) * 4
      const s = row + x * 4
      prefix[p] = prefix[p - 4] + src[s]
      prefix[p + 1] = prefix[p - 3] + src[s + 1]
      prefix[p + 2] = prefix[p - 2] + src[s + 2]
      prefix[p + 3] = prefix[p - 1] + src[s + 3]
    }
    const last = row + (width - 1) * 4
    for (let x = 0; x < width; x++) {
      const o = row + x * 4
      const r = radii[y * width + x]
      if (r <= 0) {
        dst[o] = src[o]
        dst[o + 1] = src[o + 1]
        dst[o + 2] = src[o + 2]
        dst[o + 3] = src[o + 3]
        continue
      }
      // Pixel x spans [x, x + 1], so the box spans [x - r, x + r + 1].
      const a = x - r
      const b = x + r + 1
      const norm = 1 / (b - a)
      for (let c = 0; c < 4; c++) {
        const hi = prefixAt(prefix, b, width, c, src[row + c], src[last + c])
        const lo = prefixAt(prefix, a, width, c, src[row + c], src[last + c])
        dst[o + c] = (hi - lo) * norm
      }
    }
  }
}

/**
 * Prefix sum of channel `c` up to the (fractional) edge position `u`, as if
 * the row went on forever repeating its first and last pixels.
 */
function prefixAt(prefix: Float64Array, u: number, width: number, c: number, first: number, lastValue: number): number {
  if (u <= 0) return u * first
  if (u >= width) return prefix[width * 4 + c] + (u - width) * lastValue
  const k = Math.floor(u)
  const f = u - k
  const base = prefix[k * 4 + c]
  return f === 0 ? base : base + (prefix[(k + 1) * 4 + c] - base) * f
}

/** Swap rows and columns of 4-channel float data. */
function transpose4(src: Float32Array, dst: Float32Array, width: number, height: number): void {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = (y * width + x) * 4
      const d = (x * height + y) * 4
      dst[d] = src[s]
      dst[d + 1] = src[s + 1]
      dst[d + 2] = src[s + 2]
      dst[d + 3] = src[s + 3]
    }
  }
}

function transposePlane(src: Float32Array, dst: Float32Array, width: number, height: number): void {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) dst[x * height + y] = src[y * width + x]
  }
}

/**
 * Gaussian-like blur where every pixel has its own standard deviation, given
 * in `sigmas` (one per pixel, in pixels). Built from three box blurs per
 * direction with per-pixel fractional radii, so the blur grows smoothly
 * instead of stepping between a few blur levels, and the cost doesn't grow
 * with the radius. Colors are blurred premultiplied by alpha.
 * Returns a new buffer; `input` is not modified.
 */
export function variableGaussianBlur(input: PixelBuffer, sigmas: Float32Array): PixelBuffer {
  const { width, height } = input
  if (sigmas.length !== width * height) throw new RangeError('Sigma map size does not match the image')
  const out = createPixelBuffer(width, height)
  let any = false
  const radii = new Float32Array(sigmas.length)
  for (let p = 0; p < sigmas.length; p++) {
    radii[p] = boxRadiusForSigma(sigmas[p])
    if (radii[p] > 0) any = true
  }
  if (!any) {
    out.data.set(input.data)
    return out
  }

  const src = input.data
  let a = new Float32Array(src.length)
  let b = new Float32Array(src.length)
  for (let i = 0; i < src.length; i += 4) {
    const alpha = src[i + 3] / 255
    a[i] = src[i] * alpha
    a[i + 1] = src[i + 1] * alpha
    a[i + 2] = src[i + 2] * alpha
    a[i + 3] = src[i + 3]
  }
  for (let pass = 0; pass < PASSES; pass++) {
    variableBoxRows(a, b, radii, width, height)
    ;[a, b] = [b, a]
  }
  // Columns: transpose, run the same row pass, transpose back.
  transpose4(a, b, width, height)
  ;[a, b] = [b, a]
  const radiiT = new Float32Array(radii.length)
  transposePlane(radii, radiiT, width, height)
  for (let pass = 0; pass < PASSES; pass++) {
    variableBoxRows(a, b, radiiT, height, width)
    ;[a, b] = [b, a]
  }
  transpose4(a, b, height, width)

  const dst = out.data
  for (let i = 0; i < dst.length; i += 4) {
    const alpha = b[i + 3]
    const k = alpha > 0 ? 255 / alpha : 0
    dst[i] = b[i] * k
    dst[i + 1] = b[i + 1] * k
    dst[i + 2] = b[i + 2] * k
    dst[i + 3] = alpha
  }
  return out
}

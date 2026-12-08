import { createPixelBuffer, type PixelBuffer } from '../../engine/pixels'
import { checkStop } from './stop'

/**
 * Widths of the box blurs whose repeated application approximates a Gaussian
 * with standard deviation `sigma`. Returns odd widths (one per pass), so each
 * box has a whole-pixel radius of (width - 1) / 2.
 */
export function boxSizesForGauss(sigma: number, passes = 3): number[] {
  const ideal = Math.sqrt((12 * sigma * sigma) / passes + 1)
  let lower = Math.floor(ideal)
  if (lower % 2 === 0) lower--
  const upper = lower + 2
  const m = Math.round(
    (12 * sigma * sigma - passes * lower * lower - 4 * passes * lower - 3 * passes) / (-4 * lower - 4),
  )
  return Array.from({ length: passes }, (_, i) => (i < m ? lower : upper))
}

/**
 * Box blur along each row of interleaved 4-channel float data. Pixels past the
 * edge repeat the edge pixel, so borders don't darken. Uses a running sum, so
 * the cost doesn't grow with the radius.
 */
function boxPassRows(src: Float32Array, dst: Float32Array, width: number, height: number, r: number) {
  const norm = 1 / (2 * r + 1)
  for (let y = 0; y < height; y++) {
    checkStop()
    const row = y * width * 4
    const lastPx = row + (width - 1) * 4
    // Window centred on pixel -1, so the first step below centres it on 0.
    let s0 = src[row] * (r + 1)
    let s1 = src[row + 1] * (r + 1)
    let s2 = src[row + 2] * (r + 1)
    let s3 = src[row + 3] * (r + 1)
    for (let k = 0; k < r; k++) {
      const p = row + Math.min(k, width - 1) * 4
      s0 += src[p]
      s1 += src[p + 1]
      s2 += src[p + 2]
      s3 += src[p + 3]
    }
    for (let x = 0; x < width; x++) {
      const add = x + r < width ? row + (x + r) * 4 : lastPx
      const sub = x - r - 1 >= 0 ? row + (x - r - 1) * 4 : row
      s0 += src[add] - src[sub]
      s1 += src[add + 1] - src[sub + 1]
      s2 += src[add + 2] - src[sub + 2]
      s3 += src[add + 3] - src[sub + 3]
      const o = row + x * 4
      dst[o] = s0 * norm
      dst[o + 1] = s1 * norm
      dst[o + 2] = s2 * norm
      dst[o + 3] = s3 * norm
    }
  }
}

/**
 * Box blur along each column. Sweeps row by row with one running sum per
 * column, which reads memory in order and is much faster than walking columns.
 */
function boxPassColumns(src: Float32Array, dst: Float32Array, width: number, height: number, r: number) {
  const norm = 1 / (2 * r + 1)
  const rowLen = width * 4
  const lastRow = (height - 1) * rowLen
  const sums = new Float64Array(rowLen)
  for (let i = 0; i < rowLen; i++) {
    let s = src[i] * (r + 1)
    for (let k = 0; k < r; k++) s += src[Math.min(k, height - 1) * rowLen + i]
    sums[i] = s
  }
  for (let y = 0; y < height; y++) {
    checkStop()
    const add = y + r < height ? (y + r) * rowLen : lastRow
    const sub = y - r - 1 >= 0 ? (y - r - 1) * rowLen : 0
    const o = y * rowLen
    for (let i = 0; i < rowLen; i++) {
      sums[i] += src[add + i] - src[sub + i]
      dst[o + i] = sums[i] * norm
    }
  }
}

/**
 * Gaussian blur with standard deviation `sigma` (in pixels), approximated by
 * three box blurs per direction. Colors are blurred premultiplied by alpha so
 * transparent pixels don't bleed dark fringes into their neighbours.
 * Returns a new buffer; `input` is not modified.
 */
export function gaussianBlur(input: PixelBuffer, sigma: number): PixelBuffer {
  const { width, height } = input
  const out = createPixelBuffer(width, height)
  if (!(sigma >= 0.5)) {
    out.data.set(input.data)
    return out
  }
  const a = new Float32Array(input.data.length)
  const b = new Float32Array(input.data.length)
  const src = input.data
  for (let i = 0; i < src.length; i += 4) {
    const alpha = src[i + 3] / 255
    a[i] = src[i] * alpha
    a[i + 1] = src[i + 1] * alpha
    a[i + 2] = src[i + 2] * alpha
    a[i + 3] = src[i + 3]
  }
  for (const size of boxSizesForGauss(sigma)) {
    const r = (size - 1) / 2
    if (r < 1) continue
    boxPassRows(a, b, width, height, r)
    boxPassColumns(b, a, width, height, r)
  }
  const dst = out.data
  for (let i = 0; i < dst.length; i += 4) {
    const alpha = a[i + 3]
    const k = alpha > 0 ? 255 / alpha : 0
    dst[i] = a[i] * k
    dst[i + 1] = a[i + 1] * k
    dst[i + 2] = a[i + 2] * k
    dst[i + 3] = alpha
  }
  return out
}

/** One horizontal box pass over single-channel data, edges repeated. */
function planePassRows(src: Float32Array, dst: Float32Array, width: number, height: number, r: number) {
  const norm = 1 / (2 * r + 1)
  for (let y = 0; y < height; y++) {
    checkStop()
    const row = y * width
    const last = row + width - 1
    let s = src[row] * (r + 1)
    for (let k = 0; k < r; k++) s += src[row + Math.min(k, width - 1)]
    for (let x = 0; x < width; x++) {
      const add = x + r < width ? row + x + r : last
      const sub = x - r - 1 >= 0 ? row + x - r - 1 : row
      s += src[add] - src[sub]
      dst[row + x] = s * norm
    }
  }
}

/** One vertical box pass over single-channel data, swept row by row. */
function planePassColumns(src: Float32Array, dst: Float32Array, width: number, height: number, r: number) {
  const norm = 1 / (2 * r + 1)
  const lastRow = (height - 1) * width
  const sums = new Float64Array(width)
  for (let x = 0; x < width; x++) {
    let s = src[x] * (r + 1)
    for (let k = 0; k < r; k++) s += src[Math.min(k, height - 1) * width + x]
    sums[x] = s
  }
  for (let y = 0; y < height; y++) {
    checkStop()
    const add = y + r < height ? (y + r) * width : lastRow
    const sub = y - r - 1 >= 0 ? (y - r - 1) * width : 0
    const o = y * width
    for (let x = 0; x < width; x++) {
      sums[x] += src[add + x] - src[sub + x]
      dst[o + x] = sums[x] * norm
    }
  }
}

/**
 * Gaussian blur of single-channel data (such as a mask), approximated by
 * three box blurs per direction. Pixels past the edge repeat the edge pixel.
 * Returns a new array, or `plane` itself when sigma is too small to matter.
 */
export function gaussianBlurPlane(plane: Float32Array, width: number, height: number, sigma: number): Float32Array {
  if (plane.length !== width * height) throw new RangeError('Plane size does not match width and height')
  if (!(sigma >= 0.5)) return plane
  const a = new Float32Array(plane)
  const b = new Float32Array(plane.length)
  for (const size of boxSizesForGauss(sigma)) {
    const r = (size - 1) / 2
    if (r < 1) continue
    planePassRows(a, b, width, height, r)
    planePassColumns(b, a, width, height, r)
  }
  return a
}

import type { CanvasFits } from './previewSizes'

/** Every browser we support can draw at least this many pixels (iOS Safari's cap is about 16.7 MP). */
const ALWAYS_FITS_PIXELS = 4096 * 4096

const known = new Map<string, boolean>()

/**
 * Check whether this browser can draw a canvas of the given size. Browsers
 * that hit their limit don't throw: they quietly give a blank canvas. So we
 * paint the far corner and read it back. Results are remembered for the
 * session, and the test canvas is freed straight away.
 */
export const canvasFits: CanvasFits = (width, height) => {
  if (width * height <= ALWAYS_FITS_PIXELS) return true
  const key = `${width}x${height}`
  const cached = known.get(key)
  if (cached !== undefined) return cached
  let ok = false
  const canvas = document.createElement('canvas')
  try {
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (ctx) {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(width - 1, height - 1, 1, 1)
      ok = ctx.getImageData(width - 1, height - 1, 1, 1).data[3] === 255
    }
  } catch {
    ok = false
  } finally {
    // Release the memory now rather than waiting for garbage collection.
    canvas.width = 0
    canvas.height = 0
  }
  known.set(key, ok)
  return ok
}

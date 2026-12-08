/** Longest side of the live preview, in pixels. */
export const PREVIEW_MAX_SIDE = 1024

/** Largest photo accepted, in megapixels. Each full-size layer takes 4 bytes per pixel. */
export const MAX_MEGAPIXELS = 60

/** Scale width and height down (never up) so the longest side fits `maxSide`. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (longest <= maxSide) return { width, height }
  const ratio = maxSide / longest
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  }
}

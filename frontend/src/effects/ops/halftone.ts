/** Dot shapes a halftone screen can print. */
export type DotShape = 'circle' | 'ellipse' | 'line' | 'square'

/**
 * Distance-like "spot function" inside one screen cell. (u, v) run from -0.5
 * to 0.5 across the cell. A pixel is inked when its spot value is below the
 * dot's radius, so the dot grows outward from the cell centre as the tone
 * darkens. Each function changes by about 1 per cell width, so the distance
 * to the dot edge in pixels is (radius - spot) * cell size, which gives
 * cheap anti-aliasing.
 */
export function spot(shape: DotShape, u: number, v: number): number {
  switch (shape) {
    case 'circle':
      return Math.sqrt(u * u + v * v)
    case 'ellipse':
      return Math.sqrt(u * u + 2 * v * v)
    case 'line':
      return Math.abs(v)
    case 'square':
      return Math.max(Math.abs(u), Math.abs(v))
  }
}

const LUT_SIZE = 1024
const SAMPLES = 96
const lutCache = new Map<DotShape, Float32Array>()

/**
 * Radius lookup for each ink coverage, so a tone of 30% inks 30% of the cell
 * whatever the dot shape. Built once per shape from the sorted spot values of
 * a grid of samples over the cell: the radius for coverage t is the t-th
 * quantile.
 */
export function radiusLut(shape: DotShape): Float32Array {
  const cached = lutCache.get(shape)
  if (cached) return cached
  const values = new Float32Array(SAMPLES * SAMPLES)
  for (let j = 0; j < SAMPLES; j++) {
    for (let i = 0; i < SAMPLES; i++) {
      values[j * SAMPLES + i] = spot(shape, (i + 0.5) / SAMPLES - 0.5, (j + 0.5) / SAMPLES - 0.5)
    }
  }
  values.sort()
  const lut = new Float32Array(LUT_SIZE + 1)
  lut[0] = 0
  for (let k = 1; k <= LUT_SIZE; k++) {
    const idx = Math.min(values.length - 1, Math.round((k / LUT_SIZE) * values.length) - 1)
    lut[k] = values[idx]
  }
  // Fully inked cells must cover the corners too, including their edge pixels.
  lut[LUT_SIZE] = values[values.length - 1] + 0.05
  lutCache.set(shape, lut)
  return lut
}

/** Dot radius (in cell units) for an ink coverage from 0 to 1. */
export function radiusFor(lut: Float32Array, coverage: number): number {
  const t = Math.min(1, Math.max(0, coverage))
  return lut[Math.round(t * LUT_SIZE)]
}

/**
 * Split an RGB color (0..1) into CMYK ink amounts (0..1) with full black
 * replacement: the shared darkness goes to the black plate.
 */
export function rgbToCmyk(r: number, g: number, b: number): [number, number, number, number] {
  const k = 1 - Math.max(r, g, b)
  if (k >= 1) return [0, 0, 0, 1]
  const d = 1 - k
  return [(1 - r - k) / d, (1 - g - k) / d, (1 - b - k) / d, k]
}

/**
 * Repeatable pseudo-random value in [0, 1) for an integer position and seed,
 * so grain looks the same on every render, in the preview and the export.
 */
export function hashNoise(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b9)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

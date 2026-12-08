import { clonePixelBuffer, type PixelBuffer } from './pixels'

export const BLEND_MODES = ['normal', 'multiply', 'screen', 'overlay', 'add', 'difference'] as const
export type BlendMode = (typeof BLEND_MODES)[number]

export const BLEND_MODE_LABELS: Readonly<Record<BlendMode, string>> = {
  normal: 'Normal',
  multiply: 'Multiply',
  screen: 'Screen',
  overlay: 'Overlay',
  add: 'Add',
  difference: 'Difference',
}

export function isBlendMode(value: unknown): value is BlendMode {
  return typeof value === 'string' && (BLEND_MODES as readonly string[]).includes(value)
}

/** Blend one channel (0..255) of the layer `l` over the base `b`. */
export function blendChannel(mode: BlendMode, b: number, l: number): number {
  switch (mode) {
    case 'normal':
      return l
    case 'multiply':
      return (b * l) / 255
    case 'screen':
      return 255 - ((255 - b) * (255 - l)) / 255
    case 'overlay':
      return b < 128 ? (2 * b * l) / 255 : 255 - (2 * (255 - b) * (255 - l)) / 255
    case 'add':
      return Math.min(255, b + l)
    case 'difference':
      return Math.abs(b - l)
  }
}

/**
 * Blend `layer` onto `base` in place. The layer's own alpha times `opacity`
 * (0..1) decides how much of the blended color replaces the base. An optional
 * `mask` (one 0..1 value per pixel, such as from renderAreaMask) limits where
 * the layer shows.
 */
export function blendInto(
  base: PixelBuffer,
  layer: PixelBuffer,
  mode: BlendMode,
  opacity: number,
  mask?: Float32Array | null,
): void {
  if (base.width !== layer.width || base.height !== layer.height) {
    throw new RangeError('Layer and base must be the same size')
  }
  if (mask && mask.length !== base.width * base.height) throw new RangeError('Mask and base must be the same size')
  const o = Math.min(1, Math.max(0, opacity))
  if (o === 0) return
  const bd = base.data
  const ld = layer.data
  for (let i = 0; i < bd.length; i += 4) {
    const a = (ld[i + 3] / 255) * o * (mask ? mask[i >> 2] : 1)
    if (a === 0) continue
    for (let c = 0; c < 3; c++) {
      const b = bd[i + c]
      bd[i + c] = b + (blendChannel(mode, b, ld[i + c]) - b) * a
    }
    bd[i + 3] = bd[i + 3] + (255 - bd[i + 3]) * a
  }
}

export interface BlendStep {
  readonly layer: PixelBuffer
  readonly mode: BlendMode
  readonly opacity: number
  /** Where the layer shows, one 0..1 value per pixel. Null or missing shows it everywhere. */
  readonly mask?: Float32Array | null
}

/** The photo with every layer blended on, bottom to top. `photo` is untouched. */
export function composite(photo: PixelBuffer, steps: readonly BlendStep[]): PixelBuffer {
  const out = clonePixelBuffer(photo)
  for (const step of steps) blendInto(out, step.layer, step.mode, step.opacity, step.mask)
  return out
}

/**
 * A copy of `layer` with its alpha multiplied by `mask`, so a layer exported
 * on its own is cut to its areas just as it is in the composite.
 */
export function maskLayer(layer: PixelBuffer, mask: Float32Array): PixelBuffer {
  if (mask.length !== layer.width * layer.height) throw new RangeError('Mask and layer must be the same size')
  const out = clonePixelBuffer(layer)
  const d = out.data
  for (let p = 0, i = 3; p < mask.length; p++, i += 4) d[i] = d[i] * mask[p]
  return out
}

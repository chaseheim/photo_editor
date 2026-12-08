import { createPixelBuffer } from '../engine/pixels'
import type { EffectDefinition } from './types'

export type ContrastCurve = 'linear' | 'smooth'

/**
 * Slope at the midpoint for an amount from -100 to +100. -100 flattens the
 * image to the midpoint, 0 changes nothing, +100 is a near-threshold 20x.
 */
export function contrastFactor(amount: number): number {
  const k = Math.max(-1, Math.min(1, amount / 100))
  return k < 0 ? 1 + k : 1 / (1 - 0.95 * k)
}

/**
 * Map one brightness value (0..1) through the contrast curve. Values at the
 * midpoint stay put. The linear curve clips at black and white; the smooth
 * curve bends toward them instead, so shadows and highlights keep detail.
 */
export function applyCurve(v: number, factor: number, midpoint: number, curve: ContrastCurve): number {
  if (curve === 'linear') return Math.min(1, Math.max(0, midpoint + (v - midpoint) * factor))
  // Two power curves joined at the midpoint: 0 -> 0, midpoint -> midpoint,
  // 1 -> 1, with slope `factor` at the midpoint. Keep the midpoint off the
  // ends so neither side divides by zero.
  const m = Math.min(0.99, Math.max(0.01, midpoint))
  if (v <= m) return m * Math.pow(Math.max(0, v) / m, factor)
  return 1 - (1 - m) * Math.pow(Math.max(0, 1 - v) / (1 - m), factor)
}

/** Lookup table from 0..255 input to 0..255 output. */
export function buildContrastLut(amount: number, midpoint: number, curve: ContrastCurve): Float32Array {
  const factor = contrastFactor(amount)
  const lut = new Float32Array(256)
  for (let i = 0; i < 256; i++) lut[i] = applyCurve(i / 255, factor, midpoint, curve) * 255
  return lut
}

export const contrastEffect: EffectDefinition = {
  id: 'contrast',
  name: 'Contrast',
  description: 'Pushes tones away from (or toward) a midpoint brightness.',
  category: 'light',
  settings: [
    { kind: 'range', key: 'amount', label: 'Amount', icon: 'contrast', min: -100, max: 100, step: 1, default: 25 },
    { kind: 'range', key: 'midpoint', label: 'Midpoint', icon: 'crosshair', min: 0, max: 100, step: 1, default: 50, unit: '%' },
    {
      kind: 'select',
      key: 'curve',
      label: 'Curve',
      icon: 'spline',
      options: [
        { value: 'smooth', label: 'Smooth', hint: 'Smooth S-curve that protects highlights and shadows' },
        { value: 'linear', label: 'Linear' },
      ],
      default: 'smooth',
    },
    { kind: 'toggle', key: 'brightnessOnly', label: 'Brightness only', icon: 'sun', default: true },
  ],
  render(input, settings) {
    const curve: ContrastCurve = settings.curve === 'linear' ? 'linear' : 'smooth'
    const lut = buildContrastLut(Number(settings.amount), Number(settings.midpoint) / 100, curve)
    const brightnessOnly = settings.brightnessOnly === true
    const out = createPixelBuffer(input.width, input.height)
    const src = input.data
    const dst = out.data
    for (let i = 0; i < src.length; i += 4) {
      const r = src[i]
      const g = src[i + 1]
      const b = src[i + 2]
      if (brightnessOnly) {
        // Move every channel by the same amount so hue and saturation hold.
        const luma = 0.299 * r + 0.587 * g + 0.114 * b
        const delta = lut[Math.round(luma)] - luma
        dst[i] = r + delta
        dst[i + 1] = g + delta
        dst[i + 2] = b + delta
      } else {
        dst[i] = lut[r]
        dst[i + 1] = lut[g]
        dst[i + 2] = lut[b]
      }
      dst[i + 3] = src[i + 3]
    }
    return out
  },
}

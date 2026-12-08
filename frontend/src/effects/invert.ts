import { createPixelBuffer } from '../engine/pixels'
import type { EffectDefinition } from './types'

/**
 * Placeholder effect that proves the framework end to end. It inverts the
 * photo's colors, mixed with the original by `amount`.
 */
export const invertEffect: EffectDefinition = {
  id: 'invert',
  name: 'Invert',
  description: 'Inverts the colors of the photo. A placeholder to test the effect framework.',
  category: 'color',
  settings: [
    { kind: 'range', key: 'amount', label: 'Amount', icon: 'percent', min: 0, max: 100, step: 1, default: 100, unit: '%' },
    { kind: 'toggle', key: 'keepLuminance', label: 'Brightness only', icon: 'sun-moon', default: false },
  ],
  render(input, settings) {
    const amount = Number(settings.amount) / 100
    const brightnessOnly = settings.keepLuminance === true
    const out = createPixelBuffer(input.width, input.height)
    const src = input.data
    const dst = out.data
    for (let i = 0; i < src.length; i += 4) {
      const r = src[i]
      const g = src[i + 1]
      const b = src[i + 2]
      let ir = 255 - r
      let ig = 255 - g
      let ib = 255 - b
      if (brightnessOnly) {
        // Flip brightness but keep hue: shift every channel by the same amount.
        const luma = 0.299 * r + 0.587 * g + 0.114 * b
        const delta = 255 - 2 * luma
        ir = r + delta
        ig = g + delta
        ib = b + delta
      }
      dst[i] = r + (ir - r) * amount
      dst[i + 1] = g + (ig - g) * amount
      dst[i + 2] = b + (ib - b) * amount
      dst[i + 3] = src[i + 3]
    }
    return out
  },
}

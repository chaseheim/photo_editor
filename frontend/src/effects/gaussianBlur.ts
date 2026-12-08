import { gaussianBlur } from './ops/blur'
import type { EffectDefinition } from './types'

export const gaussianBlurEffect: EffectDefinition = {
  id: 'gaussian-blur',
  name: 'Gaussian Blur',
  description: 'Softens the photo with a smooth, natural-looking blur.',
  category: 'blur',
  settings: [
    {
      kind: 'range',
      key: 'radius',
      label: 'Radius',
      icon: 'circle-dot',
      min: 0,
      max: 100,
      step: 0.5,
      default: 8,
      unit: 'px',
      scalesWithImage: true,
    },
  ],
  render(input, settings, ctx) {
    // Radius is the Gaussian's standard deviation in full-resolution pixels.
    return gaussianBlur(input, Number(settings.radius) * ctx.scale)
  },
}

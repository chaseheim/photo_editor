import { highlightMask, shiftChannels } from './ops/channelShift'
import type { EffectDefinition } from './types'

export const chromaShiftEffect: EffectDefinition = {
  id: 'chroma-shift',
  name: 'Chroma Shift',
  description: 'Splits the photo into red, green and blue and offsets them for an RGB glitch look.',
  category: 'glitch',
  settings: [
    {
      kind: 'range',
      key: 'amount',
      label: 'Amount',
      icon: 'move-horizontal',
      min: 0,
      max: 200,
      step: 1,
      default: 12,
      unit: 'px',
      scalesWithImage: true,
    },
    { kind: 'range', key: 'direction', label: 'Direction', icon: 'compass', min: 0, max: 360, step: 1, default: 0, unit: '°' },
    {
      kind: 'range',
      key: 'effectBlur',
      label: 'Effect blur',
      icon: 'droplet',
      min: 0,
      max: 50,
      step: 0.5,
      default: 0,
      unit: 'px',
      scalesWithImage: true,
    },
    { kind: 'toggle', key: 'highlightsOnly', label: 'Highlights only', icon: 'sun', default: false },
    {
      kind: 'range',
      key: 'threshold',
      label: 'Threshold',
      icon: 'sun-dim',
      min: 0,
      max: 100,
      step: 1,
      default: 70,
      unit: '%',
      visibleWhen: { key: 'highlightsOnly', equals: true },
    },
  ],
  render(input, settings, ctx) {
    // Red moves `amount` along the direction, blue the same distance back,
    // green stays. 0° points right and angles turn counter-clockwise.
    const shift = Number(settings.amount) * ctx.scale
    const angle = (Number(settings.direction) * Math.PI) / 180
    return shiftChannels(input, {
      taps: [[{ offset: 1, weight: 1 }], [{ offset: 0, weight: 1 }], [{ offset: -1, weight: 1 }]],
      field: { kind: 'uniform', dx: Math.cos(angle) * shift, dy: -Math.sin(angle) * shift },
      highlights: settings.highlightsOnly === true ? highlightMask(input, Number(settings.threshold) / 100) : undefined,
      fringeBlur: Number(settings.effectBlur) * ctx.scale,
    })
  },
}

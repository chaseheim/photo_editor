import {
  EllipseTaper,
  fringeTaps,
  highlightMask,
  prismSamplesFor,
  shiftChannels,
  type Fringe,
  type ShiftField,
} from './ops/channelShift'
import { variableGaussianBlur } from './ops/variableBlur'
import type { EffectDefinition } from './types'

const radialOnly = { key: 'mode', equals: 'radial' } as const

export const chromaticAberrationEffect: EffectDefinition = {
  id: 'chromatic-aberration',
  name: 'Chromatic Aberration',
  description: 'Adds the colored fringes of a lens that focuses colors slightly apart.',
  category: 'lens',
  settings: [
    {
      kind: 'range',
      key: 'strength',
      label: 'Strength',
      icon: 'zap',
      min: 0,
      max: 100,
      step: 1,
      default: 10,
      unit: 'px',
      scalesWithImage: true,
    },
    {
      kind: 'select',
      key: 'fringe',
      label: 'Fringe colors',
      icon: 'aperture',
      options: [
        { value: 'red-cyan', label: 'Red / Cyan', hint: 'Red splits from green and blue' },
        { value: 'red-blue', label: 'Red / Blue', hint: 'Red and blue split apart, green stays' },
        { value: 'green-magenta', label: 'Green / Magenta', hint: 'Green splits from red and blue' },
        { value: 'rgb', label: 'RGB', hint: 'Prism-style rainbow smear across the split' },
      ],
      default: 'red-cyan',
    },
    {
      kind: 'select',
      key: 'mode',
      label: 'Shift mode',
      icon: 'move',
      options: [
        { value: 'radial', label: 'Radial', hint: 'Grows from a protected center toward the corners' },
        { value: 'horizontal', label: 'Horizontal' },
        { value: 'vertical', label: 'Vertical' },
        { value: 'directional', label: 'Directional', hint: 'Shifts along any angle, like Chroma Shift' },
      ],
      default: 'radial',
    },
    {
      kind: 'range',
      key: 'direction',
      label: 'Direction',
      icon: 'compass',
      min: 0,
      max: 360,
      step: 1,
      default: 0,
      unit: '°',
      visibleWhen: { key: 'mode', equals: 'directional' },
    },
    {
      kind: 'range',
      key: 'protect',
      label: 'Protected center',
      icon: 'focus',
      min: 0,
      max: 100,
      step: 1,
      default: 40,
      unit: '%',
      visibleWhen: radialOnly,
    },
    {
      kind: 'range',
      key: 'falloff',
      label: 'Falloff',
      icon: 'spline',
      min: 5,
      max: 100,
      step: 1,
      default: 100,
      unit: '%',
      visibleWhen: radialOnly,
    },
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
    {
      kind: 'range',
      key: 'imageBlur',
      label: 'Image blur',
      icon: 'droplets',
      min: 0,
      max: 50,
      step: 0.5,
      default: 0,
      unit: 'px',
      scalesWithImage: true,
      visibleWhen: radialOnly,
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
    const { width, height } = input
    // Strength is the full split; each color group moves half of it.
    const half = (Number(settings.strength) * ctx.scale) / 2
    const fringe = String(settings.fringe) as Fringe
    const taps = fringeTaps(fringe, prismSamplesFor(half))

    let base = input
    let field: ShiftField
    if (settings.mode === 'horizontal') {
      field = { kind: 'uniform', dx: half, dy: 0 }
    } else if (settings.mode === 'vertical') {
      field = { kind: 'uniform', dx: 0, dy: half }
    } else if (settings.mode === 'directional') {
      // Same convention as Chroma Shift: 0° points right, angles turn counter-clockwise.
      const angle = (Number(settings.direction) * Math.PI) / 180
      field = { kind: 'uniform', dx: Math.cos(angle) * half, dy: -Math.sin(angle) * half }
    } else {
      const taper = new EllipseTaper(width, height, Number(settings.protect) / 100, Number(settings.falloff) / 100)
      field = { kind: 'radial', shift: half, taper }
      // Image blur follows the same taper: none at the ellipse, full at full strength.
      const imageBlur = Number(settings.imageBlur) * ctx.scale
      if (imageBlur > 0) {
        const sigmas = taper.weights(width, height)
        for (let p = 0; p < sigmas.length; p++) sigmas[p] *= imageBlur
        base = variableGaussianBlur(input, sigmas)
      }
    }

    return shiftChannels(base, {
      taps,
      field,
      highlights: settings.highlightsOnly === true ? highlightMask(base, Number(settings.threshold) / 100) : undefined,
      fringeBlur: Number(settings.effectBlur) * ctx.scale,
    })
  },
}

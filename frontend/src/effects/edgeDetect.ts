import { createPixelBuffer } from '../engine/pixels'
import { antialiasMask } from './ops/antialias'
import { gaussianBlur } from './ops/blur'
import { hexToRgb } from './ops/color'
import { canny, dilateToWidth, luminance, normalizeMagnitude, sobel } from './ops/edges'
import type { EffectDefinition } from './types'

export const edgeDetectEffect: EffectDefinition = {
  id: 'edge-detect',
  name: 'Edge Detect',
  description: 'Traces the outlines in the photo as lines.',
  category: 'stylistic',
  settings: [
    {
      kind: 'select',
      key: 'algorithm',
      label: 'Algorithm',
      icon: 'scan-line',
      options: [
        { value: 'canny', label: 'Canny', hint: 'Clean, thin lines' },
        { value: 'sobel', label: 'Sobel', hint: 'Soft, shaded lines' },
      ],
      default: 'canny',
    },
    {
      kind: 'range',
      key: 'preBlur',
      label: 'Pre-blur',
      icon: 'droplet',
      min: 0,
      max: 10,
      step: 0.5,
      default: 1.5,
      unit: 'px',
      scalesWithImage: true,
    },
    {
      kind: 'range',
      key: 'strength',
      label: 'Strength',
      icon: 'zap',
      min: 0,
      max: 400,
      step: 5,
      default: 100,
      unit: '%',
      visibleWhen: { key: 'algorithm', equals: 'sobel' },
    },
    { kind: 'range', key: 'low', label: 'Low threshold', icon: 'arrow-down-to-line', min: 0, max: 100, step: 1, default: 10, unit: '%' },
    {
      kind: 'range',
      key: 'high',
      label: 'High threshold',
      icon: 'arrow-up-to-line',
      min: 0,
      max: 100,
      step: 1,
      default: 30,
      unit: '%',
      visibleWhen: { key: 'algorithm', equals: 'canny' },
    },
    {
      kind: 'range',
      key: 'thickness',
      label: 'Line thickness',
      icon: 'pen-line',
      min: 1,
      max: 20,
      step: 1,
      default: 1,
      unit: 'px',
      scalesWithImage: true,
    },
    {
      // Measured in output pixels, not scaled: jaggies are a per-pixel effect,
      // so the preview and the export each get the same smoothing.
      kind: 'range',
      key: 'antialias',
      label: 'Anti-aliasing',
      icon: 'waves',
      min: 0,
      max: 100,
      step: 5,
      default: 50,
      unit: '%',
      // Sobel lines are already soft; the helper is for hard masks.
      visibleWhen: { key: 'algorithm', equals: 'canny' },
    },
    { kind: 'color', key: 'lineColor', label: 'Line color', icon: 'palette', default: '#ffffff' },
    {
      kind: 'select',
      key: 'background',
      label: 'Background',
      icon: 'image',
      options: [
        { value: 'black', label: 'Black' },
        { value: 'transparent', label: 'Transparent' },
      ],
      default: 'black',
    },
    { kind: 'toggle', key: 'invert', label: 'Invert', icon: 'arrow-left-right', default: false },
  ],
  render(input, settings, ctx) {
    const { width, height } = input
    const blurred = gaussianBlur(input, Number(settings.preBlur) * ctx.scale)
    const grad = sobel(luminance(blurred), width, height)
    // Thresholds are relative to this photo's strong edges, not absolute.
    normalizeMagnitude(grad.magnitude)
    const low = Number(settings.low) / 100

    // Line coverage per pixel, 0 (no line) to 1 (full line).
    let coverage: Float32Array = new Float32Array(width * height)
    if (settings.algorithm === 'sobel') {
      const gain = Number(settings.strength) / 100
      const span = Math.max(1e-6, 1 - low)
      for (let p = 0; p < coverage.length; p++) {
        coverage[p] = Math.min(1, Math.max(0, (grad.magnitude[p] * gain - low) / span))
      }
    } else {
      const high = Math.max(low, Number(settings.high) / 100)
      const edges = canny(grad, width, height, low, high)
      for (let p = 0; p < coverage.length; p++) coverage[p] = edges[p]
    }

    // Thickness is a line width in full-resolution pixels. On the preview it
    // is often a fraction of a pixel, so don't round it to whole pixels.
    coverage = dilateToWidth(coverage, width, height, Number(settings.thickness) * ctx.scale)
    if (settings.algorithm !== 'sobel') {
      coverage = antialiasMask(coverage, width, height, Number(settings.antialias) / 100)
    }

    const [lr, lg, lb] = hexToRgb(String(settings.lineColor))
    const transparent = settings.background === 'transparent'
    const invert = settings.invert === true
    const out = createPixelBuffer(width, height)
    const dst = out.data
    for (let p = 0, i = 0; p < coverage.length; p++, i += 4) {
      const c = invert ? 1 - coverage[p] : coverage[p]
      if (transparent) {
        dst[i] = lr
        dst[i + 1] = lg
        dst[i + 2] = lb
        dst[i + 3] = c * 255
      } else {
        dst[i] = lr * c
        dst[i + 1] = lg * c
        dst[i + 2] = lb * c
        dst[i + 3] = 255
      }
    }
    return out
  },
}

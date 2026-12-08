import { createPixelBuffer } from '../engine/pixels'
import { gaussianBlur } from './ops/blur'
import { hexToRgb } from './ops/color'
import { type DotShape, hashNoise, radiusFor, radiusLut, spot } from './ops/halftone'
import type { EffectDefinition } from './types'
import { checkStop } from './ops/stop'

/** One printing plate: which ink it prints, its screen angle and its shift. */
interface Plate {
  /** 0..3 for C, M, Y, K in CMYK mode; -1 for the single mono plate. */
  readonly channel: number
  readonly angleDeg: number
  readonly ink: readonly [number, number, number]
  /** Misregistration direction, multiplied by the setting. */
  readonly shift: readonly [number, number]
}

/** Process ink colors, slightly dulled for an old-print look. */
const CMYK_INKS: readonly (readonly [number, number, number])[] = [
  [0, 160, 210],
  [210, 20, 120],
  [250, 225, 20],
  [35, 31, 32],
]

/**
 * Classic screen angles (C 15°, M 75°, Y 0°, K 45°) keep the four dot grids
 * from forming moiré. They're offset together from the chosen angle, which
 * sets the black plate.
 */
export function cmykPlates(angle: number): Plate[] {
  return [
    { channel: 0, angleDeg: angle - 30, ink: CMYK_INKS[0], shift: [1, 0] },
    { channel: 1, angleDeg: angle + 30, ink: CMYK_INKS[1], shift: [0, 1] },
    { channel: 2, angleDeg: angle - 45, ink: CMYK_INKS[2], shift: [-0.7, -0.7] },
    { channel: 3, angleDeg: angle, ink: CMYK_INKS[3], shift: [0, 0] },
  ]
}

function isDotShape(value: unknown): value is DotShape {
  return value === 'circle' || value === 'ellipse' || value === 'line' || value === 'square'
}

export const vintageHalftoneEffect: EffectDefinition = {
  id: 'vintage-halftone',
  name: 'Vintage Halftone',
  description: 'Reprints the photo as halftone dots on aged paper, in one ink or four-color CMYK.',
  category: 'stylistic',
  settings: [
    {
      kind: 'select',
      key: 'mode',
      label: 'Mode',
      icon: 'printer',
      options: [
        { value: 'mono', label: 'Mono', hint: 'One ink color' },
        { value: 'cmyk', label: 'CMYK', hint: 'Four-color print: cyan, magenta, yellow and black' },
      ],
      default: 'mono',
    },
    {
      kind: 'range',
      key: 'dotSize',
      label: 'Dot size',
      icon: 'scaling',
      min: 4,
      max: 64,
      step: 1,
      default: 10,
      unit: 'px',
      scalesWithImage: true,
    },
    { kind: 'range', key: 'angle', label: 'Screen angle', icon: 'rotate-cw', min: 0, max: 90, step: 1, default: 45, unit: '°' },
    {
      kind: 'select',
      key: 'shape',
      label: 'Dot shape',
      icon: 'shapes',
      options: [
        { value: 'circle', label: 'Circle' },
        { value: 'ellipse', label: 'Ellipse' },
        { value: 'line', label: 'Line' },
        { value: 'square', label: 'Square' },
      ],
      default: 'circle',
    },
    {
      kind: 'color',
      key: 'inkColor',
      label: 'Ink color',
      icon: 'droplets',
      default: '#1f1b18',
      visibleWhen: { key: 'mode', equals: 'mono' },
    },
    {
      kind: 'select',
      key: 'background',
      label: 'Background',
      icon: 'image',
      options: [
        { value: 'paper', label: 'Paper' },
        { value: 'transparent', label: 'Transparent' },
      ],
      default: 'paper',
    },
    {
      kind: 'color',
      key: 'paperColor',
      label: 'Paper color',
      icon: 'palette',
      default: '#efe4cc',
      visibleWhen: { key: 'background', equals: 'paper' },
    },
    {
      kind: 'range',
      key: 'misregistration',
      label: 'Misregistration',
      icon: 'move',
      min: 0,
      max: 10,
      step: 0.5,
      default: 1.5,
      unit: 'px',
      scalesWithImage: true,
      visibleWhen: { key: 'mode', equals: 'cmyk' },
    },
    { kind: 'range', key: 'bleed', label: 'Ink bleed', icon: 'droplet', min: 0, max: 100, step: 1, default: 20 },
    { kind: 'range', key: 'grain', label: 'Paper grain', icon: 'sparkles', min: 0, max: 100, step: 1, default: 25 },
    { kind: 'range', key: 'fade', label: 'Fade', icon: 'sun-dim', min: 0, max: 100, step: 1, default: 15 },
  ],
  render(input, settings, ctx) {
    const { width, height } = input
    const scale = ctx.scale
    const cmyk = settings.mode === 'cmyk'
    const shape: DotShape = isDotShape(settings.shape) ? settings.shape : 'circle'
    const lut = radiusLut(shape)
    const onPaper = settings.background !== 'transparent'
    const paper = hexToRgb(String(settings.paperColor))
    const bleed = Number(settings.bleed) / 100
    const grain = Number(settings.grain) / 100
    const fade = Number(settings.fade) / 100

    // Sizes in full-resolution pixels; one output pixel is 1/scale of them.
    const cell = Number(settings.dotSize)
    const cellPx = cell * scale
    const shiftPx = Number(settings.misregistration)
    const angle = Number(settings.angle)

    // Ink bleed softens dot edges and spreads them a little (dot gain).
    const softPx = 1 + bleed * cellPx * 0.25
    const gain = bleed * 0.04
    const fadeTone = 1 - 0.4 * fade
    const inkToPaper = onPaper ? 0.3 * fade : 0

    const plates: Plate[] = cmyk
      ? cmykPlates(angle)
      : [{ channel: -1, angleDeg: angle, ink: hexToRgb(String(settings.inkColor)), shift: [0, 0] }]
    const geo = plates.map((p) => {
      const rad = (p.angleDeg * Math.PI) / 180
      const ink = p.ink.map((c, i) => c + ((onPaper ? paper[i] : 255) - c) * inkToPaper)
      return { ...p, cos: Math.cos(rad), sin: Math.sin(rad), ink }
    })

    // Each dot's size comes from the photo's tone at its cell centre; blur by
    // about a third of a cell so a single bright pixel can't decide it.
    const tone = gaussianBlur(input, cellPx * 0.3)
    const src = tone.data

    const out = createPixelBuffer(width, height)
    const dst = out.data
    const cov = new Float32Array(plates.length)
    for (let y = 0; y < height; y++) {
      checkStop()
      for (let x = 0; x < width; x++) {
        // Pixel centre in full-resolution coordinates.
        const fx = (x + 0.5) / scale
        const fy = (y + 0.5) / scale
        const gx = Math.floor(fx)
        const gy = Math.floor(fy)
        const speckle = grain > 0 ? 1 - grain * 0.45 * hashNoise(gx, gy, 2) : 1

        for (let k = 0; k < geo.length; k++) {
          const p = geo[k]
          const px = fx - p.shift[0] * shiftPx
          const py = fy - p.shift[1] * shiftPx
          // Rotate into the screen's grid and find this pixel's cell.
          const u = px * p.cos + py * p.sin
          const v = -px * p.sin + py * p.cos
          const cu = (Math.floor(u / cell) + 0.5) * cell
          const cv = (Math.floor(v / cell) + 0.5) * cell
          // Cell centre back in image pixels, clamped to the photo.
          const sx = Math.min(width - 1, Math.max(0, Math.floor((cu * p.cos - cv * p.sin) * scale)))
          const sy = Math.min(height - 1, Math.max(0, Math.floor((cu * p.sin + cv * p.cos) * scale)))
          const si = (sy * width + sx) * 4
          const r = src[si] / 255
          const g = src[si + 1] / 255
          const b = src[si + 2] / 255
          const alpha = src[si + 3] / 255
          let ink: number
          if (p.channel < 0) ink = 1 - (0.299 * r + 0.587 * g + 0.114 * b)
          else if (p.channel === 3) ink = 1 - Math.max(r, g, b)
          else {
            // Same split as rgbToCmyk, without allocating per pixel.
            const k = 1 - Math.max(r, g, b)
            const channelValue = p.channel === 0 ? r : p.channel === 1 ? g : b
            ink = k >= 1 ? 0 : (1 - channelValue - k) / (1 - k)
          }
          ink *= alpha * fadeTone

          let c = 0
          if (ink > 0.002) {
            const radius = radiusFor(lut, ink) + gain
            const d = spot(shape, (u - cu) / cell, (v - cv) / cell)
            c = Math.min(1, Math.max(0, ((radius - d) * cellPx) / softPx + 0.5))
          }
          cov[k] = c * speckle
        }

        const o = (y * width + x) * 4
        // Multiply each ink over white, like overprinted transparent inks.
        let wr = 1
        let wg = 1
        let wb = 1
        let clear = 1
        for (let k = 0; k < geo.length; k++) {
          const c = cov[k]
          const ink = geo[k].ink
          wr *= 1 - c + (c * ink[0]) / 255
          wg *= 1 - c + (c * ink[1]) / 255
          wb *= 1 - c + (c * ink[2]) / 255
          clear *= 1 - c
        }
        if (onPaper) {
          const tooth = grain > 0 ? 1 + grain * 0.12 * (hashNoise(gx, gy, 1) - 0.5) : 1
          dst[o] = paper[0] * tooth * wr
          dst[o + 1] = paper[1] * tooth * wg
          dst[o + 2] = paper[2] * tooth * wb
          dst[o + 3] = 255
        } else {
          // Un-mix the white paper so only the ink remains, with alpha.
          const a = 1 - clear
          if (a > 0.002) {
            dst[o] = ((wr - clear) / a) * 255
            dst[o + 1] = ((wg - clear) / a) * 255
            dst[o + 2] = ((wb - clear) / a) * 255
            dst[o + 3] = a * 255
          }
        }
      }
    }
    return out
  },
}

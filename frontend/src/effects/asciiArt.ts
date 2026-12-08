import { createPixelBuffer, type PixelBuffer } from '../engine/pixels'
import { contrastFactor } from './contrast'
import {
  adjustTone,
  cellIndexMap,
  charForTone,
  edgeChar,
  FONT_STACKS,
  isCharSetId,
  isFontId,
  layoutGrid,
  painterFor,
  rampFor,
  type Grid,
  type PlacedGlyph,
} from './ops/ascii'
import { gaussianBlur } from './ops/blur'
import { hexToRgb } from './ops/color'
import { canny, luminance, normalizeMagnitude, sobel } from './ops/edges'
import { checkStop } from './ops/stop'
import type { EffectDefinition } from './types'

/** Average color and tone of the photo under each cell. */
interface CellStats {
  /** Unpremultiplied RGB, 0..255, three per cell. */
  readonly rgb: Float32Array
  /** Brightness 0..1, with transparent areas counting as dark. */
  readonly tone: Float32Array
}

function cellStats(input: PixelBuffer, grid: Grid, colOf: Int32Array, rowOf: Int32Array): CellStats {
  const n = grid.cols * grid.rows
  const sum = new Float64Array(n * 4)
  const count = new Float64Array(n)
  const src = input.data
  for (let y = 0; y < input.height; y++) {
    checkStop()
    const rowBase = rowOf[y] * grid.cols
    for (let x = 0; x < input.width; x++) {
      const i = (y * input.width + x) * 4
      const c = rowBase + colOf[x]
      const a = src[i + 3] / 255
      sum[c * 4] += src[i] * a
      sum[c * 4 + 1] += src[i + 1] * a
      sum[c * 4 + 2] += src[i + 2] * a
      sum[c * 4 + 3] += a
      count[c]++
    }
  }
  const rgb = new Float32Array(n * 3)
  const tone = new Float32Array(n)
  for (let c = 0; c < n; c++) {
    const a = sum[c * 4 + 3]
    if (a > 0) {
      for (let k = 0; k < 3; k++) rgb[c * 3 + k] = sum[c * 4 + k] / a
    }
    const r = sum[c * 4]
    const g = sum[c * 4 + 1]
    const b = sum[c * 4 + 2]
    tone[c] = count[c] > 0 ? (0.299 * r + 0.587 * g + 0.114 * b) / 255 / count[c] : 0
  }
  return { rgb, tone }
}

/**
 * For each cell, the line character of the edge through it, or '' when the
 * cell holds too little edge. Uses the same Canny edges as Edge Detect.
 */
function edgeCells(input: PixelBuffer, scale: number, threshold: number, grid: Grid, colOf: Int32Array, rowOf: Int32Array): string[] {
  const { width, height } = input
  const blurred = gaussianBlur(input, 1.5 * scale)
  const grad = sobel(luminance(blurred), width, height)
  normalizeMagnitude(grad.magnitude)
  const edges = canny(grad, width, height, threshold / 3, threshold)

  const n = grid.cols * grid.rows
  const len = new Float32Array(n)
  const sxx = new Float64Array(n)
  const syy = new Float64Array(n)
  const sxy = new Float64Array(n)
  for (let y = 0; y < height; y++) {
    checkStop()
    const rowBase = rowOf[y] * grid.cols
    for (let x = 0; x < width; x++) {
      const p = y * width + x
      if (edges[p] === 0) continue
      const c = rowBase + colOf[x]
      const gx = grad.gx[p]
      const gy = grad.gy[p]
      len[c]++
      sxx[c] += gx * gx
      syy[c] += gy * gy
      sxy[c] += gx * gy
    }
  }
  // A cell counts as an edge once a line crosses about half of it. Lengths
  // are in output pixels, as is the cell, so this holds at every scale.
  const minLen = 0.5 * Math.min(grid.cellW, grid.cellH)
  const out: string[] = new Array<string>(n).fill('')
  for (let c = 0; c < n; c++) {
    if (len[c] > 0 && len[c] >= minLen) out[c] = edgeChar(sxx[c], syy[c], sxy[c])
  }
  return out
}

/** Straight-alpha "over": paint color (r, g, b) at alpha `a` onto dst[i..i+3] held as floats. */
function over(dst: Float32Array, i: number, r: number, g: number, b: number, a: number): void {
  if (a <= 0) return
  const da = dst[i + 3]
  const oa = a + da * (1 - a)
  const k = da * (1 - a)
  dst[i] = (r * a + dst[i] * k) / oa
  dst[i + 1] = (g * a + dst[i + 1] * k) / oa
  dst[i + 2] = (b * a + dst[i + 2] * k) / oa
  dst[i + 3] = oa
}

export const asciiArtEffect: EffectDefinition = {
  id: 'ascii-art',
  name: 'ASCII Art',
  description: 'Redraws the photo as text characters, tracing its edges with line characters.',
  category: 'stylistic',
  settings: [
    {
      kind: 'select',
      key: 'charset',
      label: 'Characters',
      icon: 'binary',
      options: [
        { value: 'binary', label: 'Binary', hint: 'Only 1 and 0' },
        { value: 'dense', label: 'Dense', hint: 'About 70 characters for fine shading' },
        { value: 'simple', label: 'Simple', hint: 'Ten characters: . : - = + * # % @' },
        { value: 'blocks', label: 'Blocks', hint: 'Shaded blocks: ░ ▒ ▓ █' },
        { value: 'standard', label: 'Standard', hint: 'All 95 printable ASCII characters, sorted by ink in the chosen font' },
        { value: 'retro', label: 'Retro', hint: 'Old-school ASCII art: . , : ; o x % # @' },
      ],
      default: 'standard',
    },
    {
      kind: 'select',
      key: 'font',
      label: 'Font',
      icon: 'type',
      options: [
        { value: 'monospace', label: 'Monospace', hint: "Your system's default monospace font" },
        { value: 'courier', label: 'Courier New' },
        { value: 'consolas', label: 'Consolas', hint: 'Windows font; other systems use their monospace font' },
        { value: 'lucida', label: 'Lucida Console', hint: 'Windows font; other systems use their monospace font' },
      ],
      default: 'monospace',
    },
    {
      kind: 'range',
      key: 'fontSize',
      label: 'Font size',
      icon: 'a-large-small',
      min: 4,
      max: 512,
      step: 1,
      default: 12,
      unit: 'px',
      scalesWithImage: true,
    },
    { kind: 'range', key: 'spacing', label: 'Character spacing', icon: 'move-horizontal', min: 50, max: 200, step: 5, default: 100, unit: '%' },
    { kind: 'range', key: 'lineHeight', label: 'Line height', icon: 'unfold-vertical', min: 50, max: 200, step: 5, default: 100, unit: '%' },
    { kind: 'range', key: 'contrast', label: 'Contrast', icon: 'contrast', min: -100, max: 100, step: 1, default: 0 },
    { kind: 'range', key: 'brightness', label: 'Brightness', icon: 'sun', min: -100, max: 100, step: 1, default: 0 },
    { kind: 'toggle', key: 'invert', label: 'Invert', icon: 'arrow-left-right', default: false },
    { kind: 'toggle', key: 'edges', label: 'Edge detection', icon: 'scan-line', default: true },
    {
      kind: 'range',
      key: 'edgeThreshold',
      label: 'Edge threshold',
      icon: 'arrow-up-to-line',
      min: 1,
      max: 100,
      step: 1,
      default: 30,
      unit: '%',
      visibleWhen: { key: 'edges', equals: true },
    },
    { kind: 'toggle', key: 'edgesOnly', label: 'Edges only', icon: 'pen-line', default: false, visibleWhen: { key: 'edges', equals: true } },
    {
      kind: 'select',
      key: 'textColorMode',
      label: 'Text color',
      icon: 'palette',
      options: [
        { value: 'tone', label: 'Tone Map', hint: 'Each character takes the color of the photo under it' },
        { value: 'custom', label: 'Custom' },
      ],
      default: 'custom',
    },
    { kind: 'color', key: 'textColor', label: 'Custom color', icon: 'palette', default: '#ffffff', visibleWhen: { key: 'textColorMode', equals: 'custom' } },
    { kind: 'toggle', key: 'background', label: 'Background', icon: 'paint-bucket', default: true },
    {
      kind: 'select',
      key: 'backgroundFill',
      label: 'Background fill',
      icon: 'image',
      options: [
        { value: 'original', label: 'Original', hint: 'The photo under the text' },
        { value: 'solid', label: 'Solid color' },
      ],
      default: 'original',
      visibleWhen: { key: 'background', equals: true },
    },
    {
      kind: 'range',
      key: 'backgroundBlur',
      label: 'Background blur',
      icon: 'droplet',
      min: 0,
      max: 50,
      step: 0.5,
      default: 0,
      unit: 'px',
      scalesWithImage: true,
      visibleWhen: { key: 'backgroundFill', equals: 'original' },
    },
    {
      kind: 'color',
      key: 'backgroundColor',
      label: 'Background color',
      icon: 'paint-bucket',
      default: '#000000',
      visibleWhen: { key: 'backgroundFill', equals: 'solid' },
    },
  ],
  render(input, settings, ctx) {
    const { width, height } = input
    const scale = ctx.scale
    const fontId = isFontId(settings.font) ? settings.font : 'monospace'
    const fontStack = FONT_STACKS[fontId]
    const painter = painterFor(fontStack)
    const charset = isCharSetId(settings.charset) ? settings.charset : 'standard'
    const ramp = rampFor(charset, painter, fontStack)
    const binary = charset === 'binary'

    // Sizes in full-resolution pixels; the grid scales them to the output.
    const fontSize = Number(settings.fontSize)
    const cellWFull = fontSize * painter.advance * (Number(settings.spacing) / 100)
    const cellHFull = fontSize * (Number(settings.lineHeight) / 100)
    const grid = layoutGrid(width, height, scale, cellWFull, cellHFull)
    const colOf = cellIndexMap(width, grid.cellW, grid.cols)
    const rowOf = cellIndexMap(height, grid.cellH, grid.rows)

    const stats = cellStats(input, grid, colOf, rowOf)
    const useEdges = settings.edges === true
    const edges = useEdges ? edgeCells(input, scale, Number(settings.edgeThreshold) / 100, grid, colOf, rowOf) : null
    const edgesOnly = useEdges && settings.edgesOnly === true

    const contrast = contrastFactor(Number(settings.contrast))
    const brightness = Number(settings.brightness) / 100
    const invert = settings.invert === true
    const glyphs: PlacedGlyph[] = []
    for (let row = 0; row < grid.rows; row++) {
      for (let col = 0; col < grid.cols; col++) {
        const c = row * grid.cols + col
        // Binary stays only 1s and 0s: edges are marked with a 1.
        let ch = edges?.[c] ? (binary ? '1' : edges[c]) : ''
        if (!ch) ch = edgesOnly ? ' ' : charForTone(ramp, adjustTone(stats.tone[c], contrast, brightness, invert))
        if (ch !== ' ') glyphs.push({ ch, x: (col + 0.5) * grid.cellW, y: (row + 0.5) * grid.cellH })
      }
    }
    const coverage = painter.paint(width, height, fontSize * scale, glyphs)

    // Compose bottom to top: background (the photo or a solid color), then
    // text. Without a background everything but the text stays transparent.
    const acc = new Float32Array(width * height * 4)
    if (settings.background === true) {
      if (settings.backgroundFill === 'solid') {
        const [r, g, b] = hexToRgb(String(settings.backgroundColor))
        for (let i = 0; i < acc.length; i += 4) {
          acc[i] = r
          acc[i + 1] = g
          acc[i + 2] = b
          acc[i + 3] = 1
        }
      } else {
        const photo = gaussianBlur(input, Number(settings.backgroundBlur) * scale).data
        for (let i = 0; i < acc.length; i += 4) {
          acc[i] = photo[i]
          acc[i + 1] = photo[i + 1]
          acc[i + 2] = photo[i + 2]
          acc[i + 3] = photo[i + 3] / 255
        }
      }
    }
    const toneColor = settings.textColorMode === 'tone'
    const [tr, tg, tb] = hexToRgb(String(settings.textColor))
    for (let y = 0; y < height; y++) {
      checkStop()
      const rowBase = rowOf[y] * grid.cols
      for (let x = 0; x < width; x++) {
        const p = y * width + x
        const a = coverage[p]
        if (a <= 0) continue
        if (toneColor) {
          const c = (rowBase + colOf[x]) * 3
          over(acc, p * 4, stats.rgb[c], stats.rgb[c + 1], stats.rgb[c + 2], a)
        } else {
          over(acc, p * 4, tr, tg, tb, a)
        }
      }
    }

    const out = createPixelBuffer(width, height)
    const dst = out.data
    for (let i = 0; i < acc.length; i += 4) {
      dst[i] = acc[i]
      dst[i + 1] = acc[i + 1]
      dst[i + 2] = acc[i + 2]
      dst[i + 3] = acc[i + 3] * 255
    }
    return out
  },
}

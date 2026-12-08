/**
 * Building blocks for the ASCII Art effect: character sets, the character
 * grid, per-cell tone and color, edge direction, and drawing glyphs.
 *
 * Glyphs are drawn with the browser's own text rendering on an
 * OffscreenCanvas (available in the worker). Where there is no canvas, such
 * as under Vitest in Node, a simple box stands in for each glyph so the rest
 * of the effect can still be tested.
 */
import { checkStop } from './stop'

export type CharSetId = 'binary' | 'dense' | 'simple' | 'blocks' | 'standard' | 'retro'
export type FontId = 'monospace' | 'courier' | 'consolas' | 'lucida'

/** Character ramps ordered from least ink (blank) to most ink. */
const RAMPS: Readonly<Record<Exclude<CharSetId, 'standard'>, string>> = {
  binary: ' 10',
  // Paul Bourke's 70-level ramp, reversed so it runs light to dense.
  dense: " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
  simple: ' .:-=+*#%@',
  blocks: ' ░▒▓█',
  retro: ' .,:;ox%#@',
}

/** Every printable ASCII character, space first. Sorted by ink per font at render time. */
export const PRINTABLE_ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('')

export const FONT_STACKS: Readonly<Record<FontId, string>> = {
  monospace: 'monospace',
  courier: '"Courier New", Courier, monospace',
  consolas: 'Consolas, monospace',
  lucida: '"Lucida Console", monospace',
}

export function isCharSetId(v: unknown): v is CharSetId {
  return v === 'standard' || (typeof v === 'string' && Object.hasOwn(RAMPS, v))
}

export function isFontId(v: unknown): v is FontId {
  return typeof v === 'string' && Object.hasOwn(FONT_STACKS, v)
}

/** Line characters for edge cells, by the edge's direction. */
export const EDGE_CHARS = { vertical: '|', horizontal: '-', rising: '/', falling: '\\' } as const

/**
 * Pick the line character for an edge from summed gradient products over a
 * cell (a structure tensor, so opposite gradients don't cancel). Image y
 * points down, so a gradient toward down-right means the edge rises: '/'.
 */
export function edgeChar(sxx: number, syy: number, sxy: number): string {
  // Gradient angle, folded into 0..180 degrees.
  const angle = (0.5 * Math.atan2(2 * sxy, sxx - syy) * 180) / Math.PI
  const a = (angle + 180) % 180
  if (a < 22.5 || a >= 157.5) return EDGE_CHARS.vertical
  if (a < 67.5) return EDGE_CHARS.rising
  if (a < 112.5) return EDGE_CHARS.horizontal
  return EDGE_CHARS.falling
}

/** Character for a tone from 0 (no ink) to 1 (most ink) on a light-to-dense ramp. */
export function charForTone(ramp: string, tone: number): string {
  const chars = [...ramp]
  const t = Math.min(1, Math.max(0, tone))
  return chars[Math.min(chars.length - 1, Math.floor(t * chars.length))]
}

/** Tone after contrast (a slope around mid-gray), brightness (-1..1) and invert. */
export function adjustTone(tone: number, contrast: number, brightness: number, invert: boolean): number {
  const t = Math.min(1, Math.max(0, (tone - 0.5) * contrast + 0.5 + brightness))
  return invert ? 1 - t : t
}

/**
 * The character grid, in full-resolution pixels. Laying it out at full size
 * and scaling it down for the preview keeps the same characters in the same
 * places in the preview and the export.
 */
export interface Grid {
  readonly cols: number
  readonly rows: number
  /** Cell size in output pixels. Usually fractional; never rounded. */
  readonly cellW: number
  readonly cellH: number
}

export function layoutGrid(width: number, height: number, scale: number, cellWFull: number, cellHFull: number): Grid {
  const cellW = Math.max(1e-3, cellWFull * scale)
  const cellH = Math.max(1e-3, cellHFull * scale)
  return {
    cols: Math.max(1, Math.ceil(width / cellW - 1e-6)),
    rows: Math.max(1, Math.ceil(height / cellH - 1e-6)),
    cellW,
    cellH,
  }
}

/** Cell index of every output column (or row): the cell holding the pixel's centre. */
export function cellIndexMap(size: number, cell: number, count: number): Int32Array {
  const map = new Int32Array(size)
  for (let i = 0; i < size; i++) map[i] = Math.min(count - 1, Math.floor((i + 0.5) / cell))
  return map
}

/** Something that can draw glyphs and report their ink. */
export interface GlyphPainter {
  /** Width of one character as a fraction of the font size. */
  readonly advance: number
  /** Ink coverage (0..1) per character, relative to the char with the most ink. */
  inkOf(chars: string): number[]
  /**
   * Draw characters centred on the given points, in white, and return the
   * coverage (0..1) of each output pixel.
   */
  paint(width: number, height: number, sizePx: number, glyphs: readonly PlacedGlyph[]): Float32Array
}

export interface PlacedGlyph {
  readonly ch: string
  readonly x: number
  readonly y: number
}

/** Sort a ramp's characters by measured ink, keeping space first. */
export function sortByInk(chars: string, ink: readonly number[]): string {
  return [...chars]
    .map((ch, i) => ({ ch, ink: ch === ' ' ? -1 : ink[i] }))
    .sort((a, b) => a.ink - b.ink)
    .map((g) => g.ch)
    .join('')
}

const standardCache = new Map<string, string>()

/** The light-to-dense ramp for a character set, using the painter's font for Standard. */
export function rampFor(set: CharSetId, painter: GlyphPainter, fontKey: string): string {
  if (set !== 'standard') return RAMPS[set]
  let ramp = standardCache.get(fontKey)
  if (!ramp) {
    ramp = sortByInk(PRINTABLE_ASCII, painter.inkOf(PRINTABLE_ASCII))
    standardCache.set(fontKey, ramp)
  }
  return ramp
}

/** Rough ink of a character for the canvas-free fallback painter. */
function fallbackInk(ch: string): number {
  if (ch === ' ') return 0
  const i = RAMPS.dense.indexOf(ch)
  return i < 0 ? 0.5 : i / (RAMPS.dense.length - 1)
}

/**
 * Painter used without a canvas (tests). Each glyph is a box 0.6 of the font
 * size wide and 0.7 tall, shaded by the character's rough ink.
 */
export const boxPainter: GlyphPainter = {
  advance: 0.6,
  inkOf: (chars) => [...chars].map(fallbackInk),
  paint(width, height, sizePx, glyphs) {
    const cov = new Float32Array(width * height)
    const hw = (sizePx * 0.6) / 2
    const hh = (sizePx * 0.7) / 2
    for (const g of glyphs) {
      const ink = fallbackInk(g.ch)
      if (ink === 0) continue
      const x0 = Math.max(0, Math.round(g.x - hw))
      const x1 = Math.min(width, Math.round(g.x + hw))
      const y0 = Math.max(0, Math.round(g.y - hh))
      const y1 = Math.min(height, Math.round(g.y + hh))
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) cov[y * width + x] = Math.max(cov[y * width + x], ink)
      }
    }
    return cov
  },
}

/** Painter that draws real text with an OffscreenCanvas in the given font. */
export function canvasPainter(fontStack: string): GlyphPainter {
  const probe = new OffscreenCanvas(64, 64)
  const pctx = probe.getContext('2d', { willReadFrequently: true })
  if (!pctx) throw new Error('This browser cannot draw text in the background.')
  const font = (px: number) => `${px}px ${fontStack}`
  pctx.font = font(100)
  const advance = pctx.measureText('M').width / 100 || 0.6

  return {
    advance,
    inkOf(chars) {
      // Measure at a fixed size; only the order matters.
      const size = 48
      const box = Math.ceil(size * 1.5)
      const c = new OffscreenCanvas(box, box)
      const cx = c.getContext('2d', { willReadFrequently: true })
      if (!cx) return [...chars].map(fallbackInk)
      cx.font = font(size)
      cx.textAlign = 'center'
      cx.textBaseline = 'middle'
      cx.fillStyle = '#fff'
      const ink = [...chars].map((ch) => {
        cx.clearRect(0, 0, box, box)
        cx.fillText(ch, box / 2, box / 2)
        const data = cx.getImageData(0, 0, box, box).data
        let sum = 0
        for (let i = 3; i < data.length; i += 4) sum += data[i]
        return sum
      })
      const max = Math.max(1, ...ink)
      return ink.map((v) => v / max)
    },
    paint(width, height, sizePx, glyphs) {
      const c = new OffscreenCanvas(width, height)
      const cx = c.getContext('2d', { willReadFrequently: true })
      if (!cx) throw new Error('This browser cannot draw text in the background.')
      cx.font = font(sizePx)
      cx.textAlign = 'center'
      cx.textBaseline = 'middle'
      cx.fillStyle = '#fff'
      for (let i = 0; i < glyphs.length; i++) {
        if ((i & 1023) === 0) checkStop()
        const g = glyphs[i]
        if (g.ch !== ' ') cx.fillText(g.ch, g.x, g.y)
      }
      const data = cx.getImageData(0, 0, width, height).data
      const cov = new Float32Array(width * height)
      for (let p = 0, i = 3; p < cov.length; p++, i += 4) cov[p] = data[i] / 255
      return cov
    },
  }
}

const painterCache = new Map<string, GlyphPainter>()

/** A painter for the font: real text where a canvas exists, boxes otherwise. */
export function painterFor(fontStack: string): GlyphPainter {
  if (typeof OffscreenCanvas === 'undefined') return boxPainter
  let painter = painterCache.get(fontStack)
  if (!painter) {
    painter = canvasPainter(fontStack)
    painterCache.set(fontStack, painter)
  }
  return painter
}

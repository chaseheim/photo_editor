import { describe, expect, it } from 'vitest'
import { createPixelBuffer, type PixelBuffer } from '../engine/pixels'
import { asciiArtEffect } from './asciiArt'
import {
  adjustTone,
  boxPainter,
  cellIndexMap,
  charForTone,
  edgeChar,
  layoutGrid,
  PRINTABLE_ASCII,
  rampFor,
  sortByInk,
} from './ops/ascii'
import { defaultSettings } from './settings'

function solid(width: number, height: number, rgba: [number, number, number, number]): PixelBuffer {
  const p = createPixelBuffer(width, height)
  for (let i = 0; i < p.data.length; i += 4) p.data.set(rgba, i)
  return p
}

/** Black left half, white right half. */
function stepImage(width: number, height: number): PixelBuffer {
  const p = createPixelBuffer(width, height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = x < width / 2 ? 0 : 255
      p.data.set([v, v, v, 255], (y * width + x) * 4)
    }
  }
  return p
}

const settings = (over: Record<string, string | number | boolean>) => ({ ...defaultSettings(asciiArtEffect), ...over })
const plain = { background: false, edges: false }
const px = (img: PixelBuffer, x: number, y: number) => [...img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)]

describe('ascii helpers', () => {
  it('maps tone to characters from blank to densest', () => {
    expect(charForTone(' .:#', 0)).toBe(' ')
    expect(charForTone(' .:#', 0.3)).toBe('.')
    expect(charForTone(' .:#', 1)).toBe('#')
  })

  it('counts multi-byte block characters as one each', () => {
    expect(charForTone(' ░▒▓█', 1)).toBe('█')
    expect(charForTone(' ░▒▓█', 0.5)).toBe('▒')
  })

  it('applies contrast, brightness and invert to tone', () => {
    expect(adjustTone(0.5, 1, 0, false)).toBeCloseTo(0.5)
    expect(adjustTone(0.6, 2, 0, false)).toBeCloseTo(0.7)
    expect(adjustTone(0.5, 1, 0.2, false)).toBeCloseTo(0.7)
    expect(adjustTone(0.2, 1, 0, true)).toBeCloseTo(0.8)
    expect(adjustTone(0.9, 1, 0.5, false)).toBe(1)
  })

  it('picks a line character that follows the edge', () => {
    // Gradient along x: brightness changes left to right, so the edge is vertical.
    expect(edgeChar(1, 0, 0)).toBe('|')
    expect(edgeChar(0, 1, 0)).toBe('-')
    // Gradient toward down-right (y points down): the edge rises.
    expect(edgeChar(1, 1, 1)).toBe('/')
    expect(edgeChar(1, 1, -1)).toBe('\\')
  })

  it('lays the grid out in full-resolution pixels without rounding', () => {
    const full = layoutGrid(1000, 600, 1, 7.2, 12)
    const preview = layoutGrid(250, 150, 0.25, 7.2, 12)
    expect(preview.cols).toBe(full.cols)
    expect(preview.rows).toBe(full.rows)
    expect(preview.cellW).toBeCloseTo(1.8)
  })

  it('assigns each pixel to the cell holding its centre', () => {
    expect([...cellIndexMap(5, 2.5, 2)]).toEqual([0, 0, 1, 1, 1])
  })

  it('sorts the standard set by ink, space first, and keeps every character', () => {
    const ramp = rampFor('standard', boxPainter, 'test')
    expect(ramp[0]).toBe(' ')
    expect([...ramp].sort().join('')).toBe([...PRINTABLE_ASCII].sort().join(''))
    expect(sortByInk('a b', [0.9, 0, 0.1])).toBe(' ba')
  })
})

describe('ascii art effect', () => {
  it('leaves dark areas blank and transparent by default', () => {
    const out = asciiArtEffect.render(solid(40, 24, [0, 0, 0, 255]), settings(plain), { scale: 1 })
    expect(out.data.every((v, i) => i % 4 !== 3 || v === 0)).toBe(true)
  })

  it('draws bright areas in the custom text color', () => {
    const out = asciiArtEffect.render(solid(40, 24, [255, 255, 255, 255]), settings({ ...plain, textColor: '#ff0000' }), { scale: 1 })
    // The centre of the first cell holds a glyph.
    expect(px(out, 3, 6)).toEqual([255, 0, 0, 255])
  })

  it('takes each character color from the photo in Tone Map mode', () => {
    const out = asciiArtEffect.render(solid(40, 24, [40, 200, 255, 255]), settings({ ...plain, textColorMode: 'tone' }), { scale: 1 })
    const [r, g, b, a] = px(out, 3, 6)
    expect([r, g, b]).toEqual([40, 200, 255])
    expect(a).toBeGreaterThan(0)
  })

  it('fills the background when enabled', () => {
    const out = asciiArtEffect.render(solid(40, 24, [0, 0, 0, 255]), settings({ ...plain, background: true, backgroundFill: 'solid', backgroundColor: '#102030' }), { scale: 1 })
    expect(px(out, 0, 0)).toEqual([16, 32, 48, 255])
  })

  it('shows the original under the text by default', () => {
    const out = asciiArtEffect.render(solid(40, 24, [0, 0, 255, 255]), settings({ edges: false, brightness: -100 }), { scale: 1 })
    expect(px(out, 0, 0)).toEqual([0, 0, 255, 255])
  })

  it('keeps everything but the text transparent without a background', () => {
    const out = asciiArtEffect.render(solid(40, 24, [255, 255, 255, 255]), settings({ edges: false, background: false }), { scale: 1 })
    expect(px(out, 3, 6)[3]).toBe(255)
    // Between rows of glyphs.
    expect(px(out, 3, 0)[3]).toBe(0)
  })

  it('inverts tones', () => {
    const out = asciiArtEffect.render(solid(40, 24, [0, 0, 0, 255]), settings({ ...plain, invert: true }), { scale: 1 })
    expect(px(out, 3, 6)[3]).toBe(255)
  })

  it('marks edges with line characters, and leaves the rest blank in Edges only', () => {
    // Text with tone off everywhere but the edge: a dim image with a step.
    const img = stepImage(60, 24)
    const out = asciiArtEffect.render(img, settings({ background: false, edges: true, edgesOnly: true }), { scale: 1 })
    let inked = 0
    let farInk = 0
    for (let y = 0; y < out.height; y++) {
      for (let x = 0; x < out.width; x++) {
        if (out.data[(y * out.width + x) * 4 + 3] === 0) continue
        inked++
        if (Math.abs(x - 30) > 10) farInk++
      }
    }
    expect(inked).toBeGreaterThan(0)
    expect(farInk).toBe(0)
  })

  it('renders the same grid at preview scale as at full size', () => {
    const s = settings({ ...plain, edges: false })
    const full = asciiArtEffect.render(solid(80, 48, [255, 255, 255, 255]), s, { scale: 1 })
    const half = asciiArtEffect.render(solid(40, 24, [255, 255, 255, 255]), s, { scale: 0.5 })
    // Ink coverage should be about the same share of the image.
    const share = (img: PixelBuffer) => {
      let sum = 0
      for (let i = 3; i < img.data.length; i += 4) sum += img.data[i]
      return sum / (255 * img.width * img.height)
    }
    expect(Math.abs(share(full) - share(half))).toBeLessThan(0.08)
  })

  it('marks edges with 1 in Binary, so it uses only 1 and 0', () => {
    const img = stepImage(60, 24)
    const s = settings({ background: false, edges: true, edgesOnly: true, charset: 'binary', textColor: '#ffffff' })
    const out = asciiArtEffect.render(img, s, { scale: 1 })
    const ref = asciiArtEffect.render(img, { ...s, charset: 'simple' }, { scale: 1 })
    // Same edge cells either way, drawn with a different character.
    const inked = (o: PixelBuffer) => o.data.reduce((sum, v, i) => (i % 4 === 3 ? sum + v : sum), 0)
    expect(inked(out)).toBeGreaterThan(0)
    expect(inked(out)).not.toBe(inked(ref))
  })
})

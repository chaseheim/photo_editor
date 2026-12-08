import { describe, expect, it } from 'vitest'
import { createPixelBuffer, type PixelBuffer } from '../engine/pixels'
import { edgeDetectEffect } from './edgeDetect'
import { hexToRgb } from './ops/color'
import { defaultSettings } from './settings'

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

const render = (over: Record<string, string | number | boolean>) =>
  edgeDetectEffect.render(stepImage(12, 8), { ...defaultSettings(edgeDetectEffect), preBlur: 0, ...over }, { scale: 1 })

/** Count line pixels in the middle row (lit on black, or opaque on transparent). */
function lineColumns(out: PixelBuffer, channel: 0 | 3): number[] {
  const y = 4
  const cols: number[] = []
  for (let x = 0; x < out.width; x++) if (out.data[(y * out.width + x) * 4 + channel] > 128) cols.push(x)
  return cols
}

describe('hexToRgb', () => {
  it('parses #rrggbb', () => {
    expect(hexToRgb('#ff8000')).toEqual([255, 128, 0])
  })
})

describe('edge detect effect', () => {
  it('draws one thin line at the step with Canny on black', () => {
    const out = render({})
    expect(lineColumns(out, 0)).toHaveLength(1)
    expect(out.data[3]).toBe(255)
  })

  it('thickens lines', () => {
    expect(lineColumns(render({ thickness: 3 }), 0)).toHaveLength(3)
  })

  it('uses the line color on a transparent background', () => {
    const out = render({ background: 'transparent', lineColor: '#ff0000' })
    const cols = lineColumns(out, 3)
    expect(cols).toHaveLength(1)
    const i = (4 * out.width + cols[0]) * 4
    expect([...out.data.slice(i, i + 4)]).toEqual([255, 0, 0, 255])
    expect(out.data[3]).toBe(0)
  })

  it('inverts line and background', () => {
    const out = render({ invert: true })
    expect(lineColumns(out, 0)).toHaveLength(out.width - 1)
  })

  it('draws soft two-pixel lines with Sobel and hides them under a high threshold', () => {
    expect(lineColumns(render({ algorithm: 'sobel' }), 0)).toHaveLength(2)
    expect(lineColumns(render({ algorithm: 'sobel', low: 100 }), 0)).toHaveLength(0)
  })
})

import { describe, expect, it } from 'vitest'
import { createPixelBuffer, type PixelBuffer } from '../engine/pixels'
import { defaultSettings } from './settings'
import { cmykPlates, vintageHalftoneEffect } from './vintageHalftone'

function flat(size: number, rgba: [number, number, number, number]): PixelBuffer {
  const p = createPixelBuffer(size, size)
  for (let i = 0; i < p.data.length; i += 4) p.data.set(rgba, i)
  return p
}

const clean = { bleed: 0, grain: 0, fade: 0 }
const render = (input: PixelBuffer, over: Record<string, string | number | boolean> = {}, scale = 1) =>
  vintageHalftoneEffect.render(input, { ...defaultSettings(vintageHalftoneEffect), ...clean, ...over }, { scale })

/** Average darkness (0 white .. 1 black) of the output, ignoring alpha. */
function darkness(p: PixelBuffer): number {
  let sum = 0
  for (let i = 0; i < p.data.length; i += 4) sum += 1 - (p.data[i] + p.data[i + 1] + p.data[i + 2]) / 765
  return sum / (p.width * p.height)
}

describe('cmykPlates', () => {
  it('uses the classic 15/75/0/45 screen angles at 45°', () => {
    expect(cmykPlates(45).map((p) => p.angleDeg)).toEqual([15, 75, 0, 45])
  })
})

describe('vintage halftone effect', () => {
  const white = { paperColor: '#ffffff', inkColor: '#000000' }

  it('prints bare paper for a white photo', () => {
    const out = render(flat(20, [255, 255, 255, 255]), { paperColor: '#efe4cc' })
    for (let i = 0; i < out.data.length; i += 4) expect([...out.data.slice(i, i + 4)]).toEqual([239, 228, 204, 255])
  })

  it('inks about as much of the paper as the photo is dark', () => {
    for (const v of [64, 128, 192]) {
      const out = render(flat(60, [v, v, v, 255]), white)
      expect(darkness(out)).toBeCloseTo(1 - v / 255, 1)
    }
  })

  it('keeps the same tone in the downscaled preview', () => {
    const full = render(flat(80, [100, 100, 100, 255]), white, 1)
    const preview = render(flat(40, [100, 100, 100, 255]), white, 0.5)
    expect(darkness(preview)).toBeCloseTo(darkness(full), 1)
  })

  it('prints only ink with alpha on a transparent background', () => {
    const out = render(flat(30, [128, 128, 128, 255]), { background: 'transparent', inkColor: '#ff0000' })
    let opaque = 0
    for (let i = 0; i < out.data.length; i += 4) {
      if (out.data[i + 3] > 250) {
        opaque++
        expect([out.data[i], out.data[i + 1], out.data[i + 2]]).toEqual([255, 0, 0])
      }
    }
    expect(opaque).toBeGreaterThan(0)
    expect(out.data.some((v, i) => i % 4 === 3 && v === 0)).toBe(true)
  })

  it('prints a pure cyan photo with the cyan plate only', () => {
    const out = render(flat(40, [0, 255, 255, 255]), { ...white, mode: 'cmyk', misregistration: 0 })
    for (let i = 0; i < out.data.length; i += 4) {
      // Cyan ink and white paper: red drops, green and blue stay high.
      expect(out.data[i + 1]).toBeGreaterThan(150)
      expect(out.data[i + 2]).toBeGreaterThan(200)
    }
    expect(darkness(out)).toBeGreaterThan(0.2)
  })

  it('is repeatable with grain', () => {
    const input = flat(30, [120, 140, 160, 255])
    const a = render(input, { grain: 80, mode: 'cmyk' })
    const b = render(input, { grain: 80, mode: 'cmyk' })
    expect(a.data).toEqual(b.data)
  })

  it('fade lightens the print', () => {
    const input = flat(40, [60, 60, 60, 255])
    expect(darkness(render(input, { ...white, fade: 100 }))).toBeLessThan(darkness(render(input, white)) - 0.1)
  })
})

import { describe, expect, it } from 'vitest'
import { BLEND_MODES, blendChannel, blendInto, composite, isBlendMode, maskLayer } from './blend'
import { createPixelBuffer } from './pixels'

function solid(r: number, g: number, b: number, a: number) {
  const p = createPixelBuffer(2, 1)
  for (let i = 0; i < p.data.length; i += 4) p.data.set([r, g, b, a], i)
  return p
}

describe('blendChannel', () => {
  it('matches the standard formulas', () => {
    expect(blendChannel('normal', 100, 200)).toBe(200)
    expect(blendChannel('multiply', 255, 100)).toBe(100)
    expect(blendChannel('multiply', 0, 100)).toBe(0)
    expect(blendChannel('screen', 0, 100)).toBe(100)
    expect(blendChannel('screen', 255, 100)).toBe(255)
    expect(blendChannel('overlay', 0, 200)).toBe(0)
    expect(blendChannel('overlay', 255, 50)).toBe(255)
    expect(blendChannel('add', 200, 100)).toBe(255)
    expect(blendChannel('difference', 50, 200)).toBe(150)
  })
  it('stays within 0..255 for every mode', () => {
    for (const mode of BLEND_MODES) {
      for (const b of [0, 64, 127, 128, 255]) {
        for (const l of [0, 64, 127, 128, 255]) {
          const v = blendChannel(mode, b, l)
          expect(v).toBeGreaterThanOrEqual(0)
          expect(v).toBeLessThanOrEqual(255)
        }
      }
    }
  })
})

describe('blendInto', () => {
  it('replaces the base for an opaque normal layer', () => {
    const base = solid(10, 20, 30, 255)
    blendInto(base, solid(200, 100, 50, 255), 'normal', 1)
    expect([...base.data.slice(0, 4)]).toEqual([200, 100, 50, 255])
  })
  it('mixes by opacity and layer alpha', () => {
    const base = solid(0, 0, 0, 255)
    blendInto(base, solid(200, 200, 200, 255), 'normal', 0.5)
    expect(base.data[0]).toBe(100)
    const base2 = solid(0, 0, 0, 255)
    blendInto(base2, solid(200, 200, 200, 0), 'normal', 1)
    expect(base2.data[0]).toBe(0)
  })
  it('rejects mismatched sizes', () => {
    expect(() => blendInto(createPixelBuffer(1, 1), createPixelBuffer(2, 1), 'normal', 1)).toThrow(RangeError)
  })
})

describe('composite', () => {
  it('does not change the photo and applies steps in order', () => {
    const photo = solid(100, 100, 100, 255)
    const out = composite(photo, [
      { layer: solid(255, 255, 255, 255), mode: 'normal', opacity: 1 },
      { layer: solid(128, 128, 128, 255), mode: 'multiply', opacity: 1 },
    ])
    expect(photo.data[0]).toBe(100)
    expect(out.data[0]).toBe(128)
  })
})

describe('isBlendMode', () => {
  it('accepts only known modes', () => {
    expect(isBlendMode('screen')).toBe(true)
    expect(isBlendMode('dissolve')).toBe(false)
    expect(isBlendMode(3)).toBe(false)
  })
})

describe('masks', () => {
  it('limits where a layer shows', () => {
    const base = solid(0, 0, 0, 255)
    blendInto(base, solid(200, 200, 200, 255), 'normal', 1, new Float32Array([1, 0.5]))
    expect([...base.data]).toEqual([200, 200, 200, 255, 100, 100, 100, 255])
  })

  it('passes a mask through composite', () => {
    const out = composite(solid(0, 0, 0, 255), [{ layer: solid(100, 0, 0, 255), mode: 'normal', opacity: 1, mask: new Float32Array([0, 1]) }])
    expect([...out.data]).toEqual([0, 0, 0, 255, 100, 0, 0, 255])
  })

  it('rejects a mask of the wrong size', () => {
    expect(() => blendInto(solid(0, 0, 0, 255), solid(0, 0, 0, 255), 'normal', 1, new Float32Array(3))).toThrow(RangeError)
  })

  it('cuts a layer to its mask for export without touching the original', () => {
    const layer = solid(10, 20, 30, 200)
    const cut = maskLayer(layer, new Float32Array([1, 0.5]))
    expect([...cut.data]).toEqual([10, 20, 30, 200, 10, 20, 30, 100])
    expect(layer.data[7]).toBe(200)
  })
})

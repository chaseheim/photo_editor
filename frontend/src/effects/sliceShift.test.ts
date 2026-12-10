import { describe, expect, it } from 'vitest'
import { createPixelBuffer, type PixelBuffer } from '../engine/pixels'
import { defaultSettings, validateEffectDefinition } from './settings'
import { sliceShiftEffect } from './sliceShift'

function photo(width: number, height: number): PixelBuffer {
  const img = createPixelBuffer(width, height)
  for (let i = 0; i < width * height; i++) img.data.set([(i * 7) % 256, (i * 13) % 256, 90, 255], i * 4)
  return img
}

const opaqueRows = (img: PixelBuffer) => {
  const rows = new Set<number>()
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 3] > 0) rows.add(y)
  }
  return rows
}
const opaqueCols = (img: PixelBuffer) => {
  const cols = new Set<number>()
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 3] > 0) cols.add(x)
  }
  return cols
}

describe('Slice Shift', () => {
  const base = defaultSettings(sliceShiftEffect)

  it('is a valid effect with a slice source', () => {
    expect(validateEffectDefinition(sliceShiftEffect)).toEqual([])
    expect(sliceShiftEffect.category).toBe('glitch')
    expect(sliceShiftEffect.sourceMask?.label).toBe('Slice source')
  })

  it('draws only some strips, transparent elsewhere', () => {
    const out = sliceShiftEffect.render(photo(80, 60), { ...base, count: 3, thickness: 2, variation: 0, minOffset: 5, maxOffset: 10 }, { scale: 1 })
    const rows = opaqueRows(out)
    expect(rows.size).toBeGreaterThan(0)
    expect(rows.size).toBeLessThanOrEqual(3 * 3)
  })

  it('takes strips only from the source rows', () => {
    const w = 40
    const h = 40
    const mask = new Float32Array(w * h)
    mask.fill(1, 30 * w, 35 * w)
    const out = sliceShiftEffect.render(photo(w, h), { ...base, count: 30, thickness: 1, variation: 0, minOffset: 2, maxOffset: 8 }, { scale: 1, sourceMask: mask })
    expect([...opaqueRows(out)].every((y) => y >= 29 && y <= 35)).toBe(true)
  })

  it('runs strips down the photo when vertical', () => {
    const out = sliceShiftEffect.render(
      photo(60, 80),
      { ...base, orientation: 'vertical', count: 3, thickness: 2, variation: 0, minOffset: 5, maxOffset: 5 },
      { scale: 1 },
    )
    expect(opaqueCols(out).size).toBeLessThanOrEqual(9)
    expect(opaqueRows(out).size).toBeGreaterThan(60)
  })

  it('puts strips in the same place in the preview and the export', () => {
    const settings = { ...base, count: 5, thickness: 8, variation: 0, clustering: 0, minOffset: 10, maxOffset: 40 }
    const full = opaqueRows(sliceShiftEffect.render(photo(200, 200), settings, { scale: 1 }))
    const half = opaqueRows(sliceShiftEffect.render(photo(100, 100), settings, { scale: 0.5 }))
    for (const y of half) expect(full.has(y * 2) || full.has(y * 2 + 1)).toBe(true)
  })
})

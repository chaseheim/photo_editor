import { describe, expect, it } from 'vitest'
import { createPixelBuffer, type PixelBuffer } from '../engine/pixels'
import { chooseCell, createGridFxEffect } from './gridFx'
import { invertEffect } from './invert'
import { cellEffects, getEffect } from './registry'
import { adjustSettings, defaultSettings } from './settings'
import type { EffectDefinition, SettingsValues } from './types'

/** A test effect that paints its whole input one color, so cells are easy to find. */
function paint(id: string, value: number): EffectDefinition {
  return {
    id,
    name: id,
    description: '',
    category: 'test',
    settings: [],
    render(input) {
      const out = createPixelBuffer(input.width, input.height)
      out.data.fill(value)
      return out
    },
  }
}

function photo(width: number, height: number): PixelBuffer {
  const p = createPixelBuffer(width, height)
  p.data.fill(100)
  return p
}

const grid = createGridFxEffect(() => [paint('a', 10), paint('b', 200)])
const settings = (change: Record<string, number | boolean> = {}): SettingsValues => ({
  ...defaultSettings(grid),
  ...change,
})

/** Which cells of an evenly split grid got an effect. */
function painted(out: PixelBuffer, cols: number, rows: number): boolean[] {
  const cw = out.width / cols
  const ch = out.height / rows
  const result: boolean[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      result.push(out.data[(Math.floor(r * ch + ch / 2) * out.width + Math.floor(c * cw + cw / 2)) * 4 + 3] !== 0)
    }
  }
  return result
}

describe('GridFX', () => {
  it('finds every other effect automatically, but not itself', () => {
    const ids = cellEffects().map((e) => e.id)
    expect(ids).toContain('invert')
    expect(ids).toContain('slice-shift')
    expect(ids).not.toContain('grid-fx')
    expect(getEffect('grid-fx')?.category).toBe('glitch')
  })

  it('leaves every cell transparent at 0% and fills every cell at 100%', () => {
    const input = photo(40, 40)
    const none = grid.render(input, settings({ cells: 16, amount: 0 }), { scale: 1 })
    expect(none.data.every((v) => v === 0)).toBe(true)
    const all = grid.render(input, settings({ cells: 16, amount: 100 }), { scale: 1 })
    expect(painted(all, 4, 4).every(Boolean)).toBe(true)
  })

  it('keeps the cells already picked when the percentage goes up', () => {
    const input = photo(40, 40)
    const low = painted(grid.render(input, settings({ cells: 16, amount: 30 }), { scale: 1 }), 4, 4)
    const high = painted(grid.render(input, settings({ cells: 16, amount: 70 }), { scale: 1 }), 4, 4)
    expect(low.some(Boolean)).toBe(true)
    low.forEach((on, i) => {
      if (on) expect(high[i]).toBe(true)
    })
    expect(high.filter(Boolean).length).toBeGreaterThan(low.filter(Boolean).length)
  })

  it('picks the same cells for the same seed and different ones for another', () => {
    const pool = [paint('a', 10), paint('b', 200)]
    const pick = (seed: number) =>
      Array.from({ length: 64 }, (_, i) => chooseCell(i % 8, Math.floor(i / 8), settings({ amount: 50, seed }), pool, undefined)?.effect.id ?? '-').join('')
    expect(pick(1)).toBe(pick(1))
    expect(pick(1)).not.toBe(pick(2))
  })

  it('uses hand-picked cells over random ones, including None', () => {
    const input = photo(40, 40)
    const cells = { '0,0': { effectId: 'b', settings: {} }, '1,0': { effectId: null, settings: {} } }
    const out = grid.render(input, settings({ cells: 16, amount: 100 }), { scale: 1, cells })
    expect(out.data[0]).toBe(200)
    expect(painted(out, 4, 4).slice(0, 2)).toEqual([true, false])
  })

  it('gives random cells random valid settings when asked, and defaults otherwise', () => {
    const pool = [invertEffect, getEffect('contrast')!]
    const seen = new Set<string>()
    for (let i = 0; i < 40; i++) {
      const plain = chooseCell(i, 0, settings({ amount: 100 }), pool, undefined)!
      expect(plain.settings).toEqual(defaultSettings(plain.effect))
      const random = chooseCell(i, 0, settings({ amount: 100, randomSettings: true }), pool, undefined)!
      expect(adjustSettings(random.effect, random.settings, null, null)).toEqual(random.settings)
      seen.add(JSON.stringify(random.settings))
    }
    expect(seen.size).toBeGreaterThan(2)
  })

  it('draws the same grid in a preview as in the export', () => {
    const full = photo(60, 40)
    const preview = photo(30, 20)
    const s = settings({ cells: 24, amount: 50 })
    const a = painted(grid.render(full, s, { scale: 1, photo: { width: 60, height: 40 } }), 6, 4)
    const b = painted(grid.render(preview, s, { scale: 0.5, photo: { width: 60, height: 40 } }), 6, 4)
    expect(b).toEqual(a)
  })

  describe('linked settings', () => {
    const fx = getEffect('grid-fx')!
    const photo3x2 = { width: 300, height: 200 }

    it('snaps the default count to one the photo allows', () => {
      expect(adjustSettings(fx, defaultSettings(fx), null, photo3x2).cells).toBe(24)
      expect(adjustSettings(fx, { ...defaultSettings(fx), cells: 25 }, null, photo3x2).cells).toBe(24)
    })

    it('never changes the shape when the count changes', () => {
      const before = { ...defaultSettings(fx), aspect: 0.58 }
      const after = adjustSettings(fx, { ...before, cells: 60 }, before, photo3x2)
      expect(after.aspect).toBe(0.58)
    })

    it('updates the count when a new shape changes it', () => {
      const before = adjustSettings(fx, defaultSettings(fx), null, photo3x2)
      const after = adjustSettings(fx, { ...before, aspect: 0.58 }, before, photo3x2)
      expect(after.aspect).toBe(0.58)
      expect(after.cells).toBe(25) // 3:2 cells on a 3:2 photo: 5 x 5 is nearest to 24
    })

    it('snaps the shape to common ratios even before a photo is open', () => {
      expect(adjustSettings(fx, { ...defaultSettings(fx), aspect: 0.6 }, defaultSettings(fx), null).aspect).toBe(0.58)
    })
  })
})

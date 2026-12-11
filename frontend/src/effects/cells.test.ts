import { describe, expect, it } from 'vitest'
import { cellKey, cellsKey, hasCells, parseCellKey, sanitizeCells } from './cells'
import { invertEffect } from './invert'
import { getCellEffect } from './registry'
import { defaultSettings } from './settings'

describe('cell choices', () => {
  it('round-trips cell keys', () => {
    expect(parseCellKey(cellKey(3, 12))).toEqual({ col: 3, row: 12 })
    expect(parseCellKey('a,b')).toBeNull()
  })

  it('repairs saved cells and drops unknown or grid effects', () => {
    const cells = sanitizeCells(
      {
        '0,0': { effectId: 'invert', settings: { junk: 1 } },
        '1,0': { effectId: null },
        '2,0': { effectId: 'grid-fx', settings: {} },
        '3,0': { effectId: 'nope', settings: {} },
        bad: { effectId: 'invert' },
        '4,0': 'invert',
      },
      getCellEffect,
    )
    expect(cells).toEqual({
      '0,0': { effectId: 'invert', settings: defaultSettings(invertEffect) },
      '1,0': { effectId: null, settings: {} },
    })
    expect(sanitizeCells([], getCellEffect)).toEqual({})
  })

  it('makes the same key whatever order cells and settings were added in', () => {
    const a = { '1,0': { effectId: 'x', settings: { b: 1, a: 2 } }, '0,0': { effectId: null, settings: {} } }
    const b = { '0,0': { effectId: null, settings: {} }, '1,0': { effectId: 'x', settings: { a: 2, b: 1 } } }
    expect(cellsKey(a)).toBe(cellsKey(b))
    expect(hasCells({})).toBe(false)
    expect(hasCells(a)).toBe(true)
  })
})

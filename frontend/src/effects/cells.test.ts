import { describe, expect, it } from 'vitest'
import { cellKey, cellsKey, changeCellSettings, chooseCellEffect, hasCells, parseCellKey, sanitizeCells } from './cells'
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

describe('changing one cell', () => {
  const defaults = (id: string) => ({ defaultOf: id })
  const random = { effectId: 'blur', settings: { radius: 7 } }

  it('keeps the settings of the effect the cell already shows when picking it', () => {
    expect(chooseCellEffect({}, '1,2', 'blur', random, defaults)).toEqual({ '1,2': { effectId: 'blur', settings: { radius: 7 } } })
  })

  it('starts another effect from its defaults', () => {
    expect(chooseCellEffect({}, '1,2', 'invert', random, defaults)).toEqual({ '1,2': { effectId: 'invert', settings: { defaultOf: 'invert' } } })
  })

  it('sets None, and hands a cell back to the random picks', () => {
    const none = chooseCellEffect({ '0,0': random }, '1,2', null, random, defaults)
    expect(none).toEqual({ '0,0': random, '1,2': { effectId: null, settings: {} } })
    expect(chooseCellEffect(none, '1,2', 'random', null, defaults)).toEqual({ '0,0': random })
  })

  it('turns a random cell into a hand-picked one when its settings change', () => {
    expect(changeCellSettings({}, '3,0', 'blur', { radius: 9 })).toEqual({ '3,0': { effectId: 'blur', settings: { radius: 9 } } })
  })
})

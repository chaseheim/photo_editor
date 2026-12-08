import { describe, expect, it } from 'vitest'
import { createPixelBuffer } from '../engine/pixels'
import { EFFECTS, getEffect, requireEffect } from './registry'
import { defaultSettings, validateEffectDefinition } from './settings'

describe('effect registry', () => {
  it('has unique ids', () => {
    const ids = EFFECTS.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it.each(EFFECTS.map((e) => [e.id, e] as const))('%s has a valid definition', (_id, effect) => {
    expect(validateEffectDefinition(effect)).toEqual([])
  })

  it.each(EFFECTS.map((e) => [e.id, e] as const))(
    '%s renders a same-size layer without touching its input',
    (_id, effect) => {
      const input = createPixelBuffer(3, 2)
      input.data.fill(100)
      const before = new Uint8ClampedArray(input.data)
      const out = effect.render(input, defaultSettings(effect), { scale: 1 })
      expect(out.width).toBe(3)
      expect(out.height).toBe(2)
      expect(out.data).toHaveLength(3 * 2 * 4)
      expect(input.data).toEqual(before)
    },
  )

  it('looks effects up by id', () => {
    expect(getEffect('invert')?.name).toBe('Invert')
    expect(getEffect('nope')).toBeUndefined()
    expect(() => requireEffect('nope')).toThrow(/Unknown effect/)
  })
})

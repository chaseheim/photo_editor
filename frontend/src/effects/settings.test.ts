import { describe, expect, it } from 'vitest'
import {
  defaultSettings,
  isSettingVisible,
  sanitizeSettings,
  sanitizeValue,
  settingsKey,
  validateEffectDefinition,
} from './settings'
import type { EffectDefinition, SettingDef } from './types'
import { createPixelBuffer } from '../engine/pixels'

const sample: EffectDefinition = {
  id: 'sample',
  name: 'Sample',
  description: '',
  category: 'Testing',
  settings: [
    { kind: 'range', key: 'strength', label: 'Strength', icon: 'sun', min: 0, max: 1, step: 0.1, default: 0.5 },
    { kind: 'toggle', key: 'invert', label: 'Invert', icon: 'sun', default: false },
    {
      kind: 'select',
      key: 'algo',
      label: 'Algorithm', icon: 'sun',
      options: [
        { value: 'a', label: 'A' },
        { value: 'b', label: 'B' },
      ],
      default: 'a',
    },
    { kind: 'color', key: 'color', label: 'Color', icon: 'sun', default: '#ffffff' },
  ],
  render: (input) => createPixelBuffer(input.width, input.height),
}

describe('defaultSettings', () => {
  it('uses every default', () => {
    expect(defaultSettings(sample)).toEqual({ strength: 0.5, invert: false, algo: 'a', color: '#ffffff' })
  })
})

describe('sanitizeValue', () => {
  const [range, toggle, select, color] = sample.settings
  it('clamps and snaps ranges to the step', () => {
    expect(sanitizeValue(range, 5)).toBe(1)
    expect(sanitizeValue(range, -1)).toBe(0)
    expect(sanitizeValue(range, 0.33)).toBe(0.3)
    expect(sanitizeValue(range, Number.NaN)).toBe(0.5)
    expect(sanitizeValue(range, '0.2')).toBe(0.5)
  })
  it('rejects wrong types and unknown options', () => {
    expect(sanitizeValue(toggle, 'yes')).toBe(false)
    expect(sanitizeValue(toggle, true)).toBe(true)
    expect(sanitizeValue(select, 'z')).toBe('a')
    expect(sanitizeValue(select, 'b')).toBe('b')
    expect(sanitizeValue(color, 'red')).toBe('#ffffff')
    expect(sanitizeValue(color, '#AABBCC')).toBe('#aabbcc')
  })
})

describe('sanitizeSettings', () => {
  it('fills missing keys and drops unknown ones', () => {
    expect(sanitizeSettings(sample, { strength: 0.9, extra: 1 })).toEqual({
      strength: 0.9,
      invert: false,
      algo: 'a',
      color: '#ffffff',
    })
  })
  it('handles non-objects', () => {
    expect(sanitizeSettings(sample, null)).toEqual(defaultSettings(sample))
    expect(sanitizeSettings(sample, 'nope')).toEqual(defaultSettings(sample))
  })
})

describe('settingsKey', () => {
  it('ignores key order and changes with values', () => {
    const a = settingsKey(sample, { strength: 0.5, invert: false, algo: 'a', color: '#ffffff' })
    const b = settingsKey(sample, { color: '#ffffff', algo: 'a', invert: false, strength: 0.5 })
    const c = settingsKey(sample, { strength: 0.6, invert: false, algo: 'a', color: '#ffffff' })
    expect(a).toBe(b)
    expect(a).not.toBe(c)
  })
})

describe('validateEffectDefinition', () => {
  it('accepts a valid definition', () => {
    expect(validateEffectDefinition(sample)).toEqual([])
  })
  it('reports mistakes', () => {
    const bad: EffectDefinition = {
      ...sample,
      id: 'Bad Id',
      category: '  ',
      settings: [
        { kind: 'range', key: 'x', label: 'X', icon: 'sun', min: 1, max: 0, step: 0, default: 5 },
        { kind: 'toggle', key: 'x', label: 'X', icon: 'sun', default: true },
        { kind: 'select', key: 's', label: 'S', icon: 'sun', options: [], default: 'q' },
        { kind: 'color', key: 'c', label: 'C', icon: 'sun', default: 'blue' },
      ],
    }
    expect(validateEffectDefinition(bad)).toHaveLength(9)
  })

  it('requires a known icon on every setting', () => {
    const noIcon = {
      ...sample,
      settings: [{ kind: 'toggle', key: 't', label: 'T', icon: 'not-an-icon', default: false }],
    } as unknown as EffectDefinition
    expect(validateEffectDefinition(noIcon)).toEqual(['t: unknown icon "not-an-icon"'])
  })
})

describe('isSettingVisible', () => {
  const always = sample.settings[0]
  const onlyB = { ...always, visibleWhen: { key: 'algo', equals: 'b' } }
  const aOrB = { ...always, visibleWhen: { key: 'algo', equals: ['a', 'b'] } }
  it('shows settings without a condition', () => {
    expect(isSettingVisible(always, { algo: 'a' })).toBe(true)
  })
  it('matches one value or a list of values', () => {
    expect(isSettingVisible(onlyB, { algo: 'a' })).toBe(false)
    expect(isSettingVisible(onlyB, { algo: 'b' })).toBe(true)
    expect(isSettingVisible(aOrB, { algo: 'a' })).toBe(true)
  })

  it('hides a setting whose controlling setting is hidden', () => {
    const toggle: SettingDef = { kind: 'toggle', key: 'on', label: 'On', icon: 'zap', default: true }
    const fill: SettingDef = {
      kind: 'select',
      key: 'fill',
      label: 'Fill',
      icon: 'image',
      options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }],
      default: 'b',
      visibleWhen: { key: 'on', equals: true },
    }
    const color: SettingDef = { kind: 'color', key: 'c', label: 'C', icon: 'palette', default: '#000000', visibleWhen: { key: 'fill', equals: 'b' } }
    const all = [toggle, fill, color]
    expect(isSettingVisible(color, { on: true, fill: 'b' }, all)).toBe(true)
    expect(isSettingVisible(color, { on: false, fill: 'b' }, all)).toBe(false)
    // Without the list, only the direct condition counts.
    expect(isSettingVisible(color, { on: false, fill: 'b' })).toBe(true)
  })
})

describe('validateEffectDefinition visibleWhen', () => {
  it('flags conditions on unknown or self keys', () => {
    const bad: EffectDefinition = {
      ...sample,
      settings: [
        { kind: 'toggle', key: 'x', label: 'X', icon: 'sun', default: false, visibleWhen: { key: 'nope', equals: true } },
        { kind: 'toggle', key: 'y', label: 'Y', icon: 'sun', default: false, visibleWhen: { key: 'y', equals: true } },
      ],
    }
    expect(validateEffectDefinition(bad)).toEqual([
      'x: visibleWhen points at unknown setting "nope"',
      'y: visibleWhen points at itself',
    ])
  })
})

import { describe, expect, it } from 'vitest'
import { EFFECTS } from '../effects/registry'
import { defaultLayer, initialProject, sanitizeProject, updateLayer } from './project'

describe('project state', () => {
  it('starts with one disabled layer per effect', () => {
    const p = initialProject()
    expect(p.layers.map((l) => l.effectId)).toEqual(EFFECTS.map((e) => e.id))
    expect(p.layers.every((l) => !l.enabled)).toBe(true)
  })

  it('round-trips through JSON', () => {
    const p = updateLayer(initialProject(), 'invert', { enabled: true, opacity: 0.4, blendMode: 'screen' })
    expect(sanitizeProject(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })

  it('repairs bad saved data', () => {
    const repaired = sanitizeProject({
      layers: [
        { effectId: 'unknown' },
        { effectId: 'invert', enabled: 'yes', opacity: 7, blendMode: 'weird', settings: { amount: 1000 } },
        null,
      ],
    })
    expect(repaired.layers).toEqual([
      { ...defaultLayer('invert'), opacity: 1, settings: { ...defaultLayer('invert').settings, amount: 100 } },
    ])
    expect(sanitizeProject('garbage')).toEqual({ layers: [] })
  })

  it('updates only the named layer', () => {
    const p = initialProject()
    const next = updateLayer(p, 'invert', { enabled: true })
    expect(next.layers[0].enabled).toBe(true)
    expect(p.layers[0].enabled).toBe(false)
  })
})

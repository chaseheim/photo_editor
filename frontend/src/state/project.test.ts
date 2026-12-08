import { describe, expect, it } from 'vitest'
import { addLayer, defaultLayer, hasLayer, initialProject, moveLayer, removeLayer, sanitizeProject, updateLayer } from './project'
import type { ProjectState } from './project'

/** A project with made-up layers; only the engine needs real effect ids. */
const stack = (...ids: string[]): ProjectState => ({ layers: ids.map((id) => ({ ...defaultLayer('invert'), effectId: id })) })
const ids = (p: ProjectState) => p.layers.map((l) => l.effectId)

describe('project state', () => {
  it('starts with no layers', () => {
    expect(initialProject().layers).toEqual([])
  })

  it('adds an effect once, visible and on top', () => {
    const p = addLayer(initialProject(), 'invert')
    expect(p.layers).toEqual([defaultLayer('invert')])
    expect(p.layers[0].enabled).toBe(true)
    expect(hasLayer(p, 'invert')).toBe(true)
    expect(addLayer(p, 'invert')).toBe(p)
  })

  it('removes a layer', () => {
    expect(ids(removeLayer(stack('a', 'b', 'c'), 'b'))).toEqual(['a', 'c'])
  })

  it('moves layers up and down, stopping at the ends', () => {
    const p = stack('a', 'b', 'c')
    expect(ids(moveLayer(p, 'a', 'up'))).toEqual(['b', 'a', 'c'])
    expect(ids(moveLayer(p, 'c', 'down'))).toEqual(['a', 'c', 'b'])
    expect(moveLayer(p, 'c', 'up')).toBe(p)
    expect(moveLayer(p, 'a', 'down')).toBe(p)
    expect(moveLayer(p, 'missing', 'up')).toBe(p)
  })

  it('round-trips through JSON', () => {
    const p = updateLayer(addLayer(initialProject(), 'invert'), 'invert', { enabled: false, opacity: 0.4, blendMode: 'screen' })
    expect(sanitizeProject(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })

  it('repairs bad saved data', () => {
    const repaired = sanitizeProject({
      layers: [
        { effectId: 'unknown' },
        { effectId: 'invert', enabled: 'yes', opacity: 7, blendMode: 'weird', settings: { amount: 1000 } },
        { effectId: 'invert', opacity: 0.1 },
        null,
      ],
    })
    expect(repaired.layers).toEqual([
      { ...defaultLayer('invert'), opacity: 1, settings: { ...defaultLayer('invert').settings, amount: 100 } },
    ])
    expect(sanitizeProject('garbage')).toEqual({ layers: [] })
  })

  it('updates only the named layer', () => {
    const p = stack('a', 'b')
    const next = updateLayer(p, 'b', { opacity: 0.5 })
    expect(next.layers[1].opacity).toBe(0.5)
    expect(next.layers[0].opacity).toBe(1)
    expect(p.layers[1].opacity).toBe(1)
  })
})

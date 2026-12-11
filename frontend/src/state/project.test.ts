import { describe, expect, it } from 'vitest'
import {
  addLayer,
  defaultLayer,
  fitLayersToPhoto,
  hasLayer,
  initialProject,
  moveLayer,
  removeLayer,
  sanitizeProject,
  updateLayer,
  updateLayerSettings,
} from './project'
import type { ProjectState } from './project'

/** A project with made-up layers; only the engine needs real effect ids. */
const stack = (...ids: string[]): ProjectState => ({ layers: ids.map((id) => ({ ...defaultLayer('invert'), effectId: id })) })
const ids = (p: ProjectState) => p.layers.map((l) => l.effectId)

describe('project state', () => {
  it('gives new layers no areas, so they cover the whole photo', () => {
    expect(defaultLayer('invert').mask).toEqual({ areas: [], softness: 0 })
    expect(defaultLayer('invert').sourceMask).toEqual({ areas: [], softness: 0 })
  })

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
    const mask = {
      areas: [{ id: 'a', mode: 'exclude' as const, shape: { kind: 'ellipse' as const, cx: 0.5, cy: 0.5, rx: 0.1, ry: 0.2 } }],
      softness: 8,
    }
    const p = updateLayer(addLayer(initialProject(), 'invert'), 'invert', { enabled: false, opacity: 0.4, blendMode: 'screen', mask })
    expect(sanitizeProject(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })

  it('repairs bad saved data', () => {
    const repaired = sanitizeProject({
      layers: [
        { effectId: 'unknown' },
        { effectId: 'invert', enabled: 'yes', opacity: 7, blendMode: 'weird', settings: { amount: 1000 }, mask: { areas: 'many' } },
        { effectId: 'invert', opacity: 0.1 },
        null,
      ],
    })
    expect(repaired.layers).toEqual([
      { ...defaultLayer('invert'), opacity: 1, settings: { ...defaultLayer('invert').settings, amount: 100 } },
    ])
    expect(sanitizeProject('garbage')).toEqual({ layers: [] })
  })

  it('drops source areas saved for an effect that does not use them', () => {
    const sourceMask = { areas: [{ id: 'a', mode: 'include', shape: { kind: 'box', x: 0, y: 0, width: 0.5, height: 1 } }], softness: 0 }
    const repaired = sanitizeProject({ layers: [{ effectId: 'invert', sourceMask }] })
    expect(repaired.layers[0].sourceMask).toEqual({ areas: [], softness: 0 })
  })

  it('updates only the named layer', () => {
    const p = stack('a', 'b')
    const next = updateLayer(p, 'b', { opacity: 0.5 })
    expect(next.layers[1].opacity).toBe(0.5)
    expect(next.layers[0].opacity).toBe(1)
    expect(p.layers[1].opacity).toBe(1)
  })

  it('keeps hand-picked grid cells only on layers whose effect uses them', () => {
    const cells = { '0,0': { effectId: 'invert', settings: {} }, '1,0': { effectId: 'grid-fx', settings: {} } }
    const repaired = sanitizeProject({ layers: [{ effectId: 'grid-fx', cells }, { effectId: 'invert', cells }] })
    expect(Object.keys(repaired.layers[0].cells)).toEqual(['0,0'])
    expect(repaired.layers[1].cells).toEqual({})
    expect(defaultLayer('grid-fx').cells).toEqual({})
  })

  it('lets an effect fix linked settings when one changes', () => {
    const p = addLayer(initialProject(), 'grid-fx')
    const settings = p.layers[0].settings
    const next = updateLayerSettings(p, 'grid-fx', { ...settings, cells: 25 }, { width: 300, height: 200 })
    // Square cells on a 3:2 photo: 25 is not possible, so the count moves on to 35.
    expect(next.layers[0].settings.cells).toBe(35)
  })

  it('fits linked settings to a newly opened photo, and leaves the project alone when nothing changes', () => {
    const p = addLayer(addLayer(initialProject(), 'invert'), 'grid-fx')
    const wide = fitLayersToPhoto(p, { width: 1000, height: 50 })
    expect(wide.layers[1].settings.cells).toBe(20) // one row of up to 20 cells, or two rows of 42 or more
    expect(wide.layers[0]).toBe(p.layers[0])
    const square = fitLayersToPhoto(p, { width: 300, height: 200 })
    expect(square).toBe(p)
  })
})

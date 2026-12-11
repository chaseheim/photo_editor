import { emptyAreaMask, sanitizeAreaMask, type AreaMask } from '../areas/geometry'
import { isBlendMode, type BlendMode } from '../engine/blend'
import { adjustSettings, defaultSettings, sanitizeSettings, settingsKey } from '../effects/settings'
import { sanitizeCells } from '../effects/cells'
import { getCellEffect, getEffect } from '../effects/registry'
import type { CellOverrides, PhotoSize, SettingsValues } from '../effects/types'

/**
 * The user's choices for one effect layer. Plain data only, so the whole
 * project can be saved as JSON for presets or shareable links later.
 */
export interface LayerState {
  /** Each effect can be on the photo at most once, so this also names the layer. */
  readonly effectId: string
  /** Shown in the preview and composite. The eye button in the layer list. */
  readonly enabled: boolean
  /** 0..1 */
  readonly opacity: number
  readonly blendMode: BlendMode
  readonly settings: SettingsValues
  /** Where on the photo the layer shows. No areas means everywhere. */
  readonly mask: AreaMask
  /**
   * Where the effect takes its material from, for effects that declare a
   * source mask (ignored by the rest). No areas means the whole photo.
   */
  readonly sourceMask: AreaMask
  /**
   * Grid cells the user changed by hand, for effects that use cells
   * (GridFX). Empty for the rest.
   */
  readonly cells: CellOverrides
}

/** Which of a layer's two area masks: where it shows, or where its effect takes material from. */
export type MaskTarget = 'mask' | 'sourceMask'

export interface ProjectState {
  /** Bottom to top. */
  readonly layers: readonly LayerState[]
}

export function defaultLayer(effectId: string): LayerState {
  const effect = getEffect(effectId)
  if (!effect) throw new Error(`Unknown effect "${effectId}"`)
  return { effectId, enabled: true, opacity: 1, blendMode: 'normal', settings: defaultSettings(effect), mask: emptyAreaMask(), sourceMask: emptyAreaMask(), cells: {} }
}

/** A new project has no layers; the user adds effects one at a time. */
export function initialProject(): ProjectState {
  return { layers: [] }
}

export function hasLayer(project: ProjectState, effectId: string): boolean {
  return project.layers.some((l) => l.effectId === effectId)
}

/** Put an effect on top of the stack. Does nothing if it is already added. */
export function addLayer(project: ProjectState, effectId: string): ProjectState {
  if (hasLayer(project, effectId)) return project
  return { layers: [...project.layers, defaultLayer(effectId)] }
}

export function removeLayer(project: ProjectState, effectId: string): ProjectState {
  return { layers: project.layers.filter((l) => l.effectId !== effectId) }
}

/**
 * Move a layer one step towards the top (`up`, drawn later) or the bottom
 * (`down`) of the stack. Does nothing at either end.
 */
export function moveLayer(project: ProjectState, effectId: string, direction: 'up' | 'down'): ProjectState {
  const from = project.layers.findIndex((l) => l.effectId === effectId)
  const to = direction === 'up' ? from + 1 : from - 1
  if (from < 0 || to < 0 || to >= project.layers.length) return project
  const layers = [...project.layers]
  ;[layers[from], layers[to]] = [layers[to], layers[from]]
  return { layers }
}

/**
 * Turn untrusted saved data back into a valid project. Unknown effects are
 * dropped and bad values fall back to defaults.
 */
export function sanitizeProject(raw: unknown): ProjectState {
  const rawLayers =
    raw !== null && typeof raw === 'object' && Array.isArray((raw as { layers?: unknown }).layers)
      ? ((raw as { layers: unknown[] }).layers)
      : []
  const layers: LayerState[] = []
  for (const item of rawLayers) {
    if (item === null || typeof item !== 'object') continue
    const r = item as Record<string, unknown>
    const effect = typeof r.effectId === 'string' ? getEffect(r.effectId) : undefined
    if (!effect || layers.some((l) => l.effectId === effect.id)) continue
    const opacity = typeof r.opacity === 'number' && Number.isFinite(r.opacity) ? r.opacity : 1
    layers.push({
      effectId: effect.id,
      enabled: r.enabled !== false,
      opacity: Math.min(1, Math.max(0, opacity)),
      blendMode: isBlendMode(r.blendMode) ? r.blendMode : 'normal',
      settings: sanitizeSettings(effect, r.settings),
      mask: sanitizeAreaMask(r.mask),
      sourceMask: effect.sourceMask ? sanitizeAreaMask(r.sourceMask) : emptyAreaMask(),
      cells: effect.usesCells ? sanitizeCells(r.cells, getCellEffect) : {},
    })
  }
  return { layers }
}

export function updateLayer(
  project: ProjectState,
  effectId: string,
  change: Partial<Omit<LayerState, 'effectId'>>,
): ProjectState {
  return {
    layers: project.layers.map((layer) => (layer.effectId === effectId ? { ...layer, ...change } : layer)),
  }
}

/**
 * Change a layer's settings, letting its effect fix settings that depend on
 * each other (such as GridFX's cell count following its cell shape).
 */
export function updateLayerSettings(
  project: ProjectState,
  effectId: string,
  settings: SettingsValues,
  photo: PhotoSize | null,
): ProjectState {
  const effect = getEffect(effectId)
  const layer = project.layers.find((l) => l.effectId === effectId)
  if (!effect || !layer) return project
  return updateLayer(project, effectId, { settings: adjustSettings(effect, settings, layer.settings, photo) })
}

/**
 * Fit every layer's linked settings to a photo, after it opens or a layer
 * is added. Returns the same project when nothing changes.
 */
export function fitLayersToPhoto(project: ProjectState, photo: PhotoSize | null): ProjectState {
  let changed = false
  const layers = project.layers.map((layer) => {
    const effect = getEffect(layer.effectId)
    if (!effect?.adjustSettings) return layer
    const settings = adjustSettings(effect, layer.settings, null, photo)
    if (settingsKey(effect, settings) === settingsKey(effect, layer.settings)) return layer
    changed = true
    return { ...layer, settings }
  })
  return changed ? { layers } : project
}

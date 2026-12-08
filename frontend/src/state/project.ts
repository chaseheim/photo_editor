import { isBlendMode, type BlendMode } from '../engine/blend'
import { defaultSettings, sanitizeSettings } from '../effects/settings'
import { EFFECTS, getEffect } from '../effects/registry'
import type { SettingsValues } from '../effects/types'

/**
 * The user's choices for one effect layer. Plain data only, so the whole
 * project can be saved as JSON for presets or shareable links later.
 */
export interface LayerState {
  readonly effectId: string
  readonly enabled: boolean
  /** 0..1 */
  readonly opacity: number
  readonly blendMode: BlendMode
  readonly settings: SettingsValues
}

export interface ProjectState {
  /** Bottom to top. */
  readonly layers: readonly LayerState[]
}

export function defaultLayer(effectId: string): LayerState {
  const effect = getEffect(effectId)
  if (!effect) throw new Error(`Unknown effect "${effectId}"`)
  return { effectId, enabled: false, opacity: 1, blendMode: 'normal', settings: defaultSettings(effect) }
}

/** One layer per registered effect, all switched off. */
export function initialProject(): ProjectState {
  return { layers: EFFECTS.map((e) => defaultLayer(e.id)) }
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
    if (!effect) continue
    const opacity = typeof r.opacity === 'number' && Number.isFinite(r.opacity) ? r.opacity : 1
    layers.push({
      effectId: effect.id,
      enabled: r.enabled === true,
      opacity: Math.min(1, Math.max(0, opacity)),
      blendMode: isBlendMode(r.blendMode) ? r.blendMode : 'normal',
      settings: sanitizeSettings(effect, r.settings),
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

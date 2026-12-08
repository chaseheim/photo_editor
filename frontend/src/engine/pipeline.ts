import { settingsKey } from '../effects/settings'
import { requireEffect } from '../effects/registry'
import type { EffectDefinition } from '../effects/types'
import type { LayerState } from '../state/project'
import { composite, type BlendStep } from './blend'
import { LruCache } from './cache'
import type { PixelBuffer } from './pixels'

export type Quality = 'preview' | 'full'

/**
 * Holds the photo at preview and full resolution and renders effect layers
 * from it, caching each output. Has no DOM or worker dependency so it can be
 * unit tested directly; worker.ts wraps it.
 */
export class Pipeline {
  private readonly sources: Record<Quality, PixelBuffer>
  /** Separate caches: full-resolution layers are big, so keep fewer. */
  private readonly caches: Record<Quality, LruCache<PixelBuffer>> = {
    preview: new LruCache(32),
    full: new LruCache(2),
  }
  /** Counts effect renders, so tests can check the cache is used. */
  renderCount = 0

  private readonly lookup: (id: string) => EffectDefinition

  /** `lookup` finds effects by id; tests can pass their own. */
  constructor(full: PixelBuffer, preview: PixelBuffer, lookup: (id: string) => EffectDefinition = requireEffect) {
    this.sources = { full, preview }
    this.lookup = lookup
  }

  source(quality: Quality): PixelBuffer {
    return this.sources[quality]
  }

  /** One effect's layer on its own, from the cache when possible. */
  renderLayer(layer: LayerState, quality: Quality): PixelBuffer {
    const effect = this.lookup(layer.effectId)
    const key = `${effect.id}|${settingsKey(effect, layer.settings)}`
    const cache = this.caches[quality]
    const cached = cache.get(key)
    if (cached) return cached
    const input = this.sources[quality]
    const scale = input.width / this.sources.full.width
    const output = effect.render(input, layer.settings, { scale })
    if (output.width !== input.width || output.height !== input.height) {
      throw new Error(`Effect "${effect.id}" returned a layer of the wrong size`)
    }
    this.renderCount++
    cache.set(key, output)
    return output
  }

  /** The photo with every enabled layer blended on, bottom to top. */
  renderComposite(layers: readonly LayerState[], quality: Quality): PixelBuffer {
    const steps: BlendStep[] = layers
      .filter((l) => l.enabled && l.opacity > 0)
      .map((l) => ({ layer: this.renderLayer(l, quality), mode: l.blendMode, opacity: l.opacity }))
    return composite(this.sources[quality], steps)
  }
}

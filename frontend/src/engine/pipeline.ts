import { areaMaskKey, hasAreas, type AreaMask } from '../areas/geometry'
import { renderAreaMask } from '../areas/mask'
import { settingsKey } from '../effects/settings'
import { checkStop } from '../effects/ops/stop'
import { requireEffect } from '../effects/registry'
import { cellsKey, hasCells } from '../effects/cells'
import type { EffectDefinition, RenderContext } from '../effects/types'
import type { LayerState } from '../state/project'
import { composite, maskLayer, type BlendStep } from './blend'
import { LruCache } from './cache'
import { clonePixelBuffer, type PixelBuffer } from './pixels'

/**
 * Which copy of the photo to render from: `draft` is the quick copy used
 * while a slider is moving, `preview` the size the user chose, `full` the
 * photo itself (always used for export).
 */
export type Quality = 'draft' | 'preview' | 'full'

const QUALITIES: readonly Quality[] = ['full', 'preview', 'draft']

/** Most layer results kept, and their most total memory, beyond the layers on screen. */
const CACHE_MAX_ENTRIES = 64
export const CACHE_MAX_BYTES = 256 * 1024 * 1024
/** Area masks are cheap to redraw, so only a few are kept. */
const MASK_CACHE_MAX_ENTRIES = 16
const MASK_CACHE_MAX_BYTES = 128 * 1024 * 1024

export interface PipelineOptions {
  /** Smaller copy for quick drafts. Defaults to the preview. */
  readonly draft?: PixelBuffer
  /** Finds effects by id; tests can pass their own. */
  readonly lookup?: (id: string) => EffectDefinition
  /** Memory limit for cached layers beyond those on screen, in bytes. */
  readonly cacheBytes?: number
}

/**
 * Holds the photo at each quality and renders effect layers from it, caching
 * each output. Has no DOM or worker dependency so it can be unit tested
 * directly; worker.ts wraps it.
 *
 * Qualities can share one buffer (a Full resolution preview is the full
 * photo). Shared buffers also share cache entries, so a layer rendered for
 * the preview is reused for the export without rendering it twice.
 */
export class Pipeline {
  private readonly sources: Record<Quality, PixelBuffer>
  /** For each quality, the first quality with the same buffer: the name its cache entries go under. */
  private readonly sourceKey: Record<Quality, Quality>
  /** One cache for all qualities, limited by memory rather than count. */
  private readonly cache: LruCache<PixelBuffer>
  /** Layers in the last picture shown at each on-screen quality. Kept in the cache whatever its limits. */
  private readonly onScreen = new Map<Quality, string[]>()
  /**
   * Area masks, kept apart from layers: changing a layer's areas never
   * re-renders its effect (changing its source areas does).
   */
  private readonly maskCache = new LruCache<Float32Array>({
    maxEntries: MASK_CACHE_MAX_ENTRIES,
    maxWeight: MASK_CACHE_MAX_BYTES,
    weigh: (m) => m.byteLength,
  })
  /** Counts effect renders, so tests can check the cache is used. */
  renderCount = 0
  /** Counts area mask renders. */
  maskRenderCount = 0

  private readonly lookup: (id: string) => EffectDefinition

  constructor(full: PixelBuffer, preview: PixelBuffer, options: PipelineOptions = {}) {
    this.sources = { full, preview, draft: options.draft ?? preview }
    const keyOf = (q: Quality) => QUALITIES.find((other) => this.sources[other] === this.sources[q]) ?? q
    this.sourceKey = { full: keyOf('full'), preview: keyOf('preview'), draft: keyOf('draft') }
    this.lookup = options.lookup ?? requireEffect
    this.cache = new LruCache({
      maxEntries: CACHE_MAX_ENTRIES,
      maxWeight: options.cacheBytes ?? CACHE_MAX_BYTES,
      weigh: (p) => p.data.byteLength,
    })
  }

  source(quality: Quality): PixelBuffer {
    return this.sources[quality]
  }

  /** Total memory held by cached layers, in bytes. */
  get cachedBytes(): number {
    return this.cache.weight
  }

  private cacheKey(effect: EffectDefinition, layer: LayerState, quality: Quality): string {
    const key = `${this.sourceKey[quality]}|${effect.id}|${settingsKey(effect, layer.settings)}`
    // Unlike the layer's areas, its source areas change what the effect draws.
    const withSource = effect.sourceMask && hasAreas(layer.sourceMask) ? `${key}|src:${areaMaskKey(layer.sourceMask)}` : key
    // Hand-picked grid cells change what the effect draws too.
    return effect.usesCells && hasCells(layer.cells) ? `${withSource}|cells:${cellsKey(layer.cells)}` : withSource
  }

  /** One effect's layer on its own, from the cache when possible. */
  renderLayer(layer: LayerState, quality: Quality): PixelBuffer {
    const effect = this.lookup(layer.effectId)
    const key = this.cacheKey(effect, layer, quality)
    const cached = this.cache.get(key)
    if (cached) return cached
    checkStop()
    const input = this.sources[quality]
    const scale = input.width / this.sources.full.width
    const sourceMask = effect.sourceMask ? this.renderMask(layer.sourceMask, quality) : null
    const { width, height } = this.sources.full
    const ctx: RenderContext = {
      scale,
      photo: { width, height },
      ...(sourceMask ? { sourceMask } : {}),
      ...(effect.usesCells && hasCells(layer.cells) ? { cells: layer.cells } : {}),
    }
    const output = effect.render(input, layer.settings, ctx)
    if (output.width !== input.width || output.height !== input.height) {
      throw new Error(`Effect "${effect.id}" returned a layer of the wrong size`)
    }
    this.renderCount++
    this.cache.set(key, output)
    return output
  }

  /** An area mask (a layer's areas or its source areas) at this quality, or null when it has no areas. */
  renderMask(mask: AreaMask, quality: Quality): Float32Array | null {
    if (!hasAreas(mask)) return null
    const key = `${this.sourceKey[quality]}|${areaMaskKey(mask)}`
    const cached = this.maskCache.get(key)
    if (cached) return cached
    checkStop()
    const input = this.sources[quality]
    const out = renderAreaMask(mask, input.width, input.height, input.width / this.sources.full.width)
    if (!out) return null
    this.maskRenderCount++
    this.maskCache.set(key, out)
    return out
  }

  /**
   * One layer on its own as it shows in the composite: cut to its areas.
   * Returns a buffer the caller may keep or hand off: never the cached one.
   */
  renderLayerForExport(layer: LayerState, quality: Quality): PixelBuffer {
    const pixels = this.renderLayer(layer, quality)
    const mask = this.renderMask(layer.mask, quality)
    return mask ? maskLayer(pixels, mask) : clonePixelBuffer(pixels)
  }

  /** The photo with every enabled layer blended on, bottom to top. */
  renderComposite(layers: readonly LayerState[], quality: Quality): PixelBuffer {
    const visible = layers.filter((l) => l.enabled && l.opacity > 0)
    if (quality !== 'full') {
      // Keep what's on screen cached, so changing one layer doesn't evict the others.
      // Exports aren't pinned: they would hold on to a lot of memory for a one-off.
      this.onScreen.set(
        quality,
        visible.map((l) => this.cacheKey(this.lookup(l.effectId), l, quality)),
      )
      this.cache.pin([...this.onScreen.values()].flat())
    }
    const steps: BlendStep[] = visible.map((l) => ({
      layer: this.renderLayer(l, quality),
      mode: l.blendMode,
      opacity: l.opacity,
      mask: this.renderMask(l.mask, quality),
    }))
    checkStop()
    return composite(this.sources[quality], steps)
  }
}

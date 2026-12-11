import { describe, expect, it } from 'vitest'
import type { AreaMask } from '../areas/geometry'
import { invertEffect } from '../effects/invert'
import { RenderStopped, runStoppable } from '../effects/ops/stop'
import type { EffectDefinition } from '../effects/types'
import { defaultLayer } from '../state/project'
import { Pipeline } from './pipeline'
import { createPixelBuffer } from './pixels'

function photo(width: number, height: number) {
  const p = createPixelBuffer(width, height)
  for (let i = 0; i < p.data.length; i += 4) p.data.set([10, 20, 30, 255], i)
  return p
}

describe('Pipeline', () => {
  it('caches layers by effect and settings', () => {
    const pipeline = new Pipeline(photo(4, 4), photo(2, 2))
    const layer = { ...defaultLayer('invert'), enabled: true }
    const first = pipeline.renderLayer(layer, 'preview')
    expect(pipeline.renderLayer(layer, 'preview')).toBe(first)
    expect(pipeline.renderCount).toBe(1)

    pipeline.renderLayer({ ...layer, settings: { ...layer.settings, amount: 50 } }, 'preview')
    expect(pipeline.renderCount).toBe(2)
    // Going back to the earlier settings reuses the cached result.
    expect(pipeline.renderLayer(layer, 'preview')).toBe(first)
    expect(pipeline.renderCount).toBe(2)
  })

  it('renders at the requested resolution', () => {
    const pipeline = new Pipeline(photo(4, 4), photo(2, 2))
    const layer = defaultLayer('invert')
    expect(pipeline.renderLayer(layer, 'preview').width).toBe(2)
    expect(pipeline.renderLayer(layer, 'full').width).toBe(4)
  })

  it('skips disabled layers when compositing', () => {
    const pipeline = new Pipeline(photo(2, 2), photo(1, 1))
    const off = { ...defaultLayer('invert'), enabled: false }
    const out = pipeline.renderComposite([off], 'preview')
    expect([...out.data]).toEqual([10, 20, 30, 255])
    expect(pipeline.renderCount).toBe(0)

    const on = pipeline.renderComposite([{ ...off, enabled: true }], 'preview')
    expect([...on.data]).toEqual([245, 235, 225, 255])
  })

  it('passes the preview scale to effects', () => {
    const scales: number[] = []
    const spy: EffectDefinition = {
      ...invertEffect,
      render(input, settings, ctx) {
        scales.push(ctx.scale)
        return invertEffect.render(input, settings, ctx)
      },
    }
    const pipeline = new Pipeline(photo(8, 8), photo(2, 2), { lookup: () => spy })
    const layer = defaultLayer('invert')
    pipeline.renderLayer(layer, 'preview')
    pipeline.renderLayer(layer, 'full')
    expect(scales).toEqual([0.25, 1])
  })

  it('rejects layers of the wrong size', () => {
    const broken: EffectDefinition = { ...invertEffect, render: () => createPixelBuffer(1, 1) }
    const pipeline = new Pipeline(photo(4, 4), photo(2, 2), { lookup: () => broken })
    expect(() => pipeline.renderLayer(defaultLayer('invert'), 'preview')).toThrow(/wrong size/)
  })

  it('rejects unknown effects', () => {
    const pipeline = new Pipeline(photo(1, 1), photo(1, 1))
    expect(() => pipeline.renderLayer({ ...defaultLayer('invert'), effectId: 'nope' }, 'preview')).toThrow()
  })

  it('shares pixels and cached layers when the preview is the full photo', () => {
    const full = photo(4, 4)
    const pipeline = new Pipeline(full, full)
    const layer = defaultLayer('invert')
    const shown = pipeline.renderLayer(layer, 'preview')
    expect(pipeline.renderLayer(layer, 'full')).toBe(shown)
    expect(pipeline.renderCount).toBe(1)
    expect(pipeline.source('preview')).toBe(pipeline.source('full'))
  })

  it('renders drafts from their own smaller copy', () => {
    const pipeline = new Pipeline(photo(8, 8), photo(4, 4), { draft: photo(2, 2) })
    const layer = defaultLayer('invert')
    expect(pipeline.renderComposite([layer], 'draft').width).toBe(2)
    expect(pipeline.renderComposite([layer], 'preview').width).toBe(4)
    expect(pipeline.renderCount).toBe(2)
  })

  it('keeps on-screen layers cached when memory runs over the limit', () => {
    // Each 4 x 4 layer is 64 bytes, so five of them pass a 256-byte limit.
    const big = photo(4, 4)
    const layers = ['invert', 'contrast', 'gaussian-blur', 'edge-detect', 'vintage-halftone'].map((id) => ({
      ...defaultLayer(id),
      opacity: 0.5,
    }))
    // Fast stand-ins for the real effects, each under its own id.
    const pipeline = new Pipeline(big, big, { lookup: (id) => ({ ...invertEffect, id }), cacheBytes: 256 })
    pipeline.renderComposite(layers, 'preview')
    expect(pipeline.renderCount).toBe(5)
    expect(pipeline.cachedBytes).toBeGreaterThan(256)
    // Nothing changed, so nothing renders again.
    pipeline.renderComposite(layers, 'preview')
    expect(pipeline.renderCount).toBe(5)
    // Removing a layer lets the cache drop back under its limit.
    pipeline.renderComposite(layers.slice(1), 'preview')
    expect(pipeline.cachedBytes).toBeLessThanOrEqual(256)
  })

  it('stops between layers when asked, without caching anything unfinished', () => {
    const pipeline = new Pipeline(photo(4, 4), photo(2, 2), { lookup: (id) => ({ ...invertEffect, id }) })
    const layers = ['a', 'b', 'c'].map((id) => ({ ...defaultLayer('invert'), effectId: id, opacity: 0.5 }))
    const stopAfterOne = () => pipeline.renderCount >= 1
    expect(() => runStoppable(stopAfterOne, () => pipeline.renderComposite(layers, 'preview'))).toThrow(RenderStopped)
    expect(pipeline.renderCount).toBe(1)
    // The finished layer stays cached; the rest render next time.
    pipeline.renderComposite(layers, 'preview')
    expect(pipeline.renderCount).toBe(3)
  })

  describe('areas', () => {
    const leftHalf: AreaMask = {
      areas: [{ id: 'a', mode: 'include', shape: { kind: 'box', x: 0, y: 0, width: 0.5, height: 1 } }],
      softness: 0,
    }

    it('shows a layer only inside its areas', () => {
      const pipeline = new Pipeline(photo(4, 1), photo(2, 1))
      const layer = { ...defaultLayer('invert'), mask: leftHalf }
      const out = pipeline.renderComposite([layer], 'full')
      expect([...out.data]).toEqual([245, 235, 225, 255, 245, 235, 225, 255, 10, 20, 30, 255, 10, 20, 30, 255])
      // The same areas land in the same place at preview size.
      expect([...pipeline.renderComposite([layer], 'preview').data]).toEqual([245, 235, 225, 255, 10, 20, 30, 255])
    })

    it('changes areas without rendering the effect again', () => {
      const pipeline = new Pipeline(photo(4, 1), photo(2, 1))
      const layer = defaultLayer('invert')
      pipeline.renderComposite([layer], 'preview')
      pipeline.renderComposite([{ ...layer, mask: leftHalf }], 'preview')
      pipeline.renderComposite([{ ...layer, mask: { ...leftHalf, softness: 2 } }], 'preview')
      expect(pipeline.renderCount).toBe(1)
      expect(pipeline.maskRenderCount).toBe(2)
      // Back to earlier areas: the mask comes from the cache.
      pipeline.renderComposite([{ ...layer, mask: leftHalf }], 'preview')
      expect(pipeline.maskRenderCount).toBe(2)
    })

    it('cuts a single-layer export to its areas, leaving the cache intact', () => {
      const pipeline = new Pipeline(photo(2, 1), photo(2, 1))
      const layer = { ...defaultLayer('invert'), mask: leftHalf }
      const out = pipeline.renderLayerForExport(layer, 'full')
      expect([out.data[3], out.data[7]]).toEqual([255, 0])
      expect(pipeline.renderLayer(layer, 'full').data[7]).toBe(255)
      expect(pipeline.renderLayerForExport(defaultLayer('invert'), 'full')).not.toBe(pipeline.renderLayer(layer, 'full'))
    })
  })

  describe('source areas', () => {
    const leftHalf: AreaMask = {
      areas: [{ id: 'a', mode: 'include', shape: { kind: 'box', x: 0, y: 0, width: 0.5, height: 1 } }],
      softness: 0,
    }
    /** Records the source mask each render gets. */
    function spyEffect(declares: boolean) {
      const seen: (number[] | null)[] = []
      const effect: EffectDefinition = {
        ...invertEffect,
        sourceMask: declares
          ? { label: 'Source', hint: 'h', emptyNote: 'e', includeHint: 'i', excludeHint: 'x' }
          : undefined,
        render(input, settings, ctx) {
          seen.push(ctx.sourceMask ? [...ctx.sourceMask] : null)
          return invertEffect.render(input, settings, ctx)
        },
      }
      return { effect, seen }
    }

    it('hands the source areas to effects that use them, at each quality', () => {
      const { effect, seen } = spyEffect(true)
      const pipeline = new Pipeline(photo(4, 1), photo(2, 1), { lookup: () => effect })
      const layer = { ...defaultLayer('invert'), sourceMask: leftHalf }
      pipeline.renderLayer(layer, 'full')
      pipeline.renderLayer(layer, 'preview')
      pipeline.renderLayer(defaultLayer('invert'), 'preview')
      expect(seen).toEqual([[1, 1, 0, 0], [1, 0], null])
    })

    it('re-renders the effect when its source areas change, but not for its other areas', () => {
      const { effect } = spyEffect(true)
      const pipeline = new Pipeline(photo(4, 1), photo(2, 1), { lookup: () => effect })
      const layer = defaultLayer('invert')
      pipeline.renderLayer(layer, 'preview')
      pipeline.renderLayer({ ...layer, sourceMask: leftHalf }, 'preview')
      expect(pipeline.renderCount).toBe(2)
      pipeline.renderLayer({ ...layer, sourceMask: leftHalf, mask: leftHalf }, 'preview')
      pipeline.renderLayer(layer, 'preview')
      expect(pipeline.renderCount).toBe(2)
    })

    it('ignores source areas for effects that do not use them', () => {
      const { effect, seen } = spyEffect(false)
      const pipeline = new Pipeline(photo(4, 1), photo(2, 1), { lookup: () => effect })
      const layer = defaultLayer('invert')
      pipeline.renderLayer(layer, 'preview')
      pipeline.renderLayer({ ...layer, sourceMask: leftHalf }, 'preview')
      expect(seen).toEqual([null])
      expect(pipeline.maskRenderCount).toBe(0)
    })
  })

  describe('grid cells', () => {
    const cells = { '0,0': { effectId: 'invert', settings: {} } }
    function spyEffect(usesCells: boolean) {
      const seen: unknown[] = []
      const effect: EffectDefinition = {
        ...invertEffect,
        usesCells,
        render(input, settings, ctx) {
          seen.push([ctx.cells ?? null, ctx.photo])
          return invertEffect.render(input, settings, ctx)
        },
      }
      return { effect, seen }
    }

    it('hands hand-picked cells and the photo size to effects that use cells, and re-renders when they change', () => {
      const { effect, seen } = spyEffect(true)
      const pipeline = new Pipeline(photo(4, 2), photo(2, 1), { lookup: () => effect })
      const layer = defaultLayer('invert')
      pipeline.renderLayer(layer, 'preview')
      pipeline.renderLayer({ ...layer, cells }, 'preview')
      pipeline.renderLayer({ ...layer, cells: { '0,0': { effectId: 'invert', settings: {} } } }, 'preview')
      expect(pipeline.renderCount).toBe(2)
      expect(seen).toEqual([
        [null, { width: 4, height: 2 }],
        [cells, { width: 4, height: 2 }],
      ])
    })

    it('ignores cells for effects that do not use them', () => {
      const { effect, seen } = spyEffect(false)
      const pipeline = new Pipeline(photo(4, 2), photo(2, 1), { lookup: () => effect })
      pipeline.renderLayer(defaultLayer('invert'), 'preview')
      pipeline.renderLayer({ ...defaultLayer('invert'), cells }, 'preview')
      expect(pipeline.renderCount).toBe(1)
      expect(seen).toEqual([[null, { width: 4, height: 2 }]])
    })
  })
})

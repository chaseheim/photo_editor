import { describe, expect, it } from 'vitest'
import { invertEffect } from '../effects/invert'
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
    const pipeline = new Pipeline(photo(8, 8), photo(2, 2), () => spy)
    const layer = defaultLayer('invert')
    pipeline.renderLayer(layer, 'preview')
    pipeline.renderLayer(layer, 'full')
    expect(scales).toEqual([0.25, 1])
  })

  it('rejects layers of the wrong size', () => {
    const broken: EffectDefinition = { ...invertEffect, render: () => createPixelBuffer(1, 1) }
    const pipeline = new Pipeline(photo(4, 4), photo(2, 2), () => broken)
    expect(() => pipeline.renderLayer(defaultLayer('invert'), 'preview')).toThrow(/wrong size/)
  })

  it('rejects unknown effects', () => {
    const pipeline = new Pipeline(photo(1, 1), photo(1, 1))
    expect(() => pipeline.renderLayer({ ...defaultLayer('invert'), effectId: 'nope' }, 'preview')).toThrow()
  })
})

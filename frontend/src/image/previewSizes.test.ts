import { describe, expect, it } from 'vitest'
import {
  formatBytes,
  formatMegapixels,
  isPreviewSizeId,
  layerBytes,
  previewChoices,
  previewDimensions,
  resolvePreviewSize,
  shouldAskPreviewSize,
  type CanvasFits,
} from './previewSizes'

const anySize: CanvasFits = () => true
/** Like iOS Safari: nothing over 16.7 MP. */
const ios: CanvasFits = (w, h) => w * h <= 16_777_216

describe('previewDimensions', () => {
  it('keeps the aspect ratio and the longest side at the option size', () => {
    expect(previewDimensions(6000, 4000, 'fast')).toEqual({ width: 720, height: 480 })
    expect(previewDimensions(6000, 4000, 'standard')).toEqual({ width: 1024, height: 683 })
    expect(previewDimensions(6000, 4000, 'detailed')).toEqual({ width: 2048, height: 1365 })
    expect(previewDimensions(4000, 6000, 'high')).toEqual({ width: 2731, height: 4096 })
    expect(previewDimensions(6000, 4000, 'full')).toEqual({ width: 6000, height: 4000 })
  })
  it('never scales a small photo up', () => {
    expect(previewDimensions(800, 600, 'high')).toEqual({ width: 800, height: 600 })
  })
})

describe('previewChoices', () => {
  it('offers all five sizes for a big photo, smallest first', () => {
    const ids = previewChoices(6000, 4000, anySize).map((c) => c.option.id)
    expect(ids).toEqual(['fast', 'standard', 'detailed', 'high', 'full'])
  })
  it('folds sizes at or above the photo into Full resolution', () => {
    expect(previewChoices(1500, 1000, anySize).map((c) => c.option.id)).toEqual(['fast', 'standard', 'full'])
    expect(previewChoices(2048, 1000, anySize).map((c) => c.option.id)).toEqual(['fast', 'standard', 'full'])
  })
  it('shows memory per layer', () => {
    const full = previewChoices(6000, 4000, anySize).at(-1)!
    expect(full.bytesPerLayer).toBe(96_000_000)
  })
  it('warns on Full always, and on High only for big photos', () => {
    const big = previewChoices(6000, 4000, anySize)
    expect(big.find((c) => c.option.id === 'full')!.warning).toMatch(/several seconds.*96 MB.*caution/s)
    expect(big.find((c) => c.option.id === 'high')!.warning).toMatch(/lag/)
    expect(big.find((c) => c.option.id === 'standard')!.warning).toBeNull()

    const small = previewChoices(5000, 1000, anySize)
    expect(small.find((c) => c.option.id === 'high')!.warning).toBeNull()
    expect(small.find((c) => c.option.id === 'full')!.warning).toMatch(/memory/)
  })
  it('disables sizes the browser cannot draw, with the reason', () => {
    const choices = previewChoices(6000, 4000, ios)
    expect(choices.find((c) => c.option.id === 'full')!.disabledReason).toMatch(/24 MP/)
    expect(choices.find((c) => c.option.id === 'high')!.disabledReason).toBeNull()
  })
})

describe('resolvePreviewSize', () => {
  it('uses the wanted size when it works', () => {
    expect(resolvePreviewSize(6000, 4000, 'detailed', anySize)).toEqual({
      id: 'detailed',
      width: 2048,
      height: 1365,
      reduced: false,
    })
  })
  it('treats a size above the photo as Full resolution, without calling it reduced', () => {
    expect(resolvePreviewSize(1500, 1000, 'high', anySize)).toEqual({ id: 'full', width: 1500, height: 1000, reduced: false })
  })
  it('falls back to the largest size the browser can draw', () => {
    expect(resolvePreviewSize(6000, 4000, 'full', ios)).toEqual({ id: 'high', width: 4096, height: 2731, reduced: true })
  })
  it('handles photos no bigger than the standard preview', () => {
    expect(resolvePreviewSize(1000, 800, 'standard', anySize)).toEqual({ id: 'full', width: 1000, height: 800, reduced: false })
    expect(resolvePreviewSize(1000, 800, 'fast', anySize).id).toBe('fast')
  })
})

describe('helpers', () => {
  it('asks only when the photo is bigger than the standard preview', () => {
    expect(shouldAskPreviewSize(1024, 768)).toBe(false)
    expect(shouldAskPreviewSize(1025, 768)).toBe(true)
  })
  it('formats sizes', () => {
    expect(formatBytes(layerBytes(6000, 4000))).toBe('96 MB')
    expect(formatBytes(layerBytes(1024, 683))).toBe('2.8 MB')
    expect(formatBytes(400_000)).toBe('400 KB')
    expect(formatMegapixels(6000, 4000)).toBe('24 MP')
    expect(formatMegapixels(2048, 1365)).toBe('2.8 MP')
  })
  it('recognises valid ids', () => {
    expect(isPreviewSizeId('high')).toBe(true)
    expect(isPreviewSizeId('ask')).toBe(false)
  })
})

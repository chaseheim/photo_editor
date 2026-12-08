import { describe, expect, it } from 'vitest'
import { createPixelBuffer } from '../engine/pixels'
import { applyCurve, buildContrastLut, contrastEffect, contrastFactor } from './contrast'

function pixel(r: number, g: number, b: number, a = 255) {
  const p = createPixelBuffer(1, 1)
  p.data.set([r, g, b, a])
  return p
}

const settings = (over: Record<string, number | string | boolean> = {}) => ({
  amount: 50,
  midpoint: 50,
  curve: 'linear',
  brightnessOnly: false,
  ...over,
})

describe('contrastFactor', () => {
  it('is 1 at 0, 0 at -100, and large at +100', () => {
    expect(contrastFactor(0)).toBe(1)
    expect(contrastFactor(-100)).toBe(0)
    expect(contrastFactor(100)).toBeCloseTo(20)
  })
})

describe('applyCurve', () => {
  it.each(['linear', 'smooth'] as const)('%s keeps the midpoint fixed', (curve) => {
    expect(applyCurve(0.3, 3, 0.3, curve)).toBeCloseTo(0.3)
  })
  it('smooth curve keeps black and white and never clips', () => {
    for (let v = 0; v <= 1; v += 0.05) {
      const out = applyCurve(v, 5, 0.5, 'smooth')
      expect(out).toBeGreaterThanOrEqual(0)
      expect(out).toBeLessThanOrEqual(1)
    }
    expect(applyCurve(0, 5, 0.5, 'smooth')).toBe(0)
    expect(applyCurve(1, 5, 0.5, 'smooth')).toBe(1)
  })
  it('smooth curve is monotonic', () => {
    const lut = buildContrastLut(80, 0.4, 'smooth')
    for (let i = 1; i < 256; i++) expect(lut[i]).toBeGreaterThanOrEqual(lut[i - 1])
  })
  it('linear curve clips at the ends', () => {
    expect(applyCurve(0.9, 4, 0.5, 'linear')).toBe(1)
    expect(applyCurve(0.1, 4, 0.5, 'linear')).toBe(0)
  })
})

describe('contrast effect', () => {
  it('changes nothing at amount 0', () => {
    for (const curve of ['linear', 'smooth']) {
      const out = contrastEffect.render(pixel(30, 120, 220, 77), settings({ amount: 0, curve }), { scale: 1 })
      expect([...out.data]).toEqual([30, 120, 220, 77])
    }
  })
  it('spreads tones apart and keeps alpha', () => {
    const out = contrastEffect.render(pixel(100, 155, 128, 10), settings(), { scale: 1 })
    expect(out.data[0]).toBeLessThan(100)
    expect(out.data[1]).toBeGreaterThan(155)
    expect(out.data[3]).toBe(10)
  })
  it('flattens to the midpoint at -100', () => {
    const out = contrastEffect.render(pixel(0, 255, 40), settings({ amount: -100, midpoint: 40 }), { scale: 1 })
    expect([...out.data.slice(0, 3)]).toEqual([102, 102, 102])
  })
  it('keeps channel differences in brightness-only mode', () => {
    const out = contrastEffect.render(pixel(180, 160, 140), settings({ brightnessOnly: true }), { scale: 1 })
    expect(out.data[0] - out.data[1]).toBeCloseTo(20, -1)
    expect(out.data[1] - out.data[2]).toBeCloseTo(20, -1)
    expect(out.data[1]).toBeGreaterThan(160)
  })
})

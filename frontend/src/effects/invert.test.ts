import { describe, expect, it } from 'vitest'
import { createPixelBuffer } from '../engine/pixels'
import { invertEffect } from './invert'

function pixel(r: number, g: number, b: number, a = 255) {
  const p = createPixelBuffer(1, 1)
  p.data.set([r, g, b, a])
  return p
}

describe('invert effect', () => {
  it('inverts fully at 100%', () => {
    const out = invertEffect.render(pixel(10, 200, 0, 128), { amount: 100, keepLuminance: false }, { scale: 1 })
    expect([...out.data]).toEqual([245, 55, 255, 128])
  })
  it('leaves the photo unchanged at 0%', () => {
    const out = invertEffect.render(pixel(10, 200, 0), { amount: 0, keepLuminance: false }, { scale: 1 })
    expect([...out.data]).toEqual([10, 200, 0, 255])
  })
  it('flips brightness while keeping gray neutral in brightness-only mode', () => {
    const out = invertEffect.render(pixel(50, 50, 50), { amount: 100, keepLuminance: true }, { scale: 1 })
    expect([...out.data]).toEqual([205, 205, 205, 255])
  })
})

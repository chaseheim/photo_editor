import { describe, expect, it } from 'vitest'
import { createPixelBuffer, type PixelBuffer } from '../engine/pixels'
import { chromaticAberrationEffect } from './chromaticAberration'
import { defaultSettings, isSettingVisible } from './settings'

function noise(width: number, height: number): PixelBuffer {
  const img = createPixelBuffer(width, height)
  let s = 1
  for (let i = 0; i < img.data.length; i += 4) {
    s = (s * 1103515245 + 12345) >>> 0
    const v = s >>> 24
    img.data.set([v, (v * 7) & 255, (v * 13) & 255, 255], i)
  }
  return img
}
const px = (img: PixelBuffer, x: number, y: number) => Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4))

describe('Chromatic Aberration', () => {
  const base = defaultSettings(chromaticAberrationEffect)

  it('leaves the protected center untouched in radial mode', () => {
    const img = noise(60, 40)
    const out = chromaticAberrationEffect.render(img, { ...base, strength: 8, imageBlur: 4 }, { scale: 1 })
    expect(px(out, 30, 20)).toEqual(px(img, 30, 20))
    expect(px(out, 0, 0)).not.toEqual(px(img, 0, 0))
  })

  it('directional mode follows the angle like Chroma Shift', () => {
    // A white dot on black: at 90° with Red / Blue, red moves up and blue down.
    const img = createPixelBuffer(21, 21)
    for (let i = 0; i < img.data.length; i += 4) img.data[i + 3] = 255
    img.data.set([255, 255, 255, 255], (10 * 21 + 10) * 4)
    const out = chromaticAberrationEffect.render(img, { ...base, mode: 'directional', direction: 90, fringe: 'red-blue', strength: 6 }, { scale: 1 })
    expect(px(out, 10, 7)).toEqual([255, 0, 0, 255])
    expect(px(out, 10, 13)).toEqual([0, 0, 255, 255])
  })

  it('shows Direction only in directional mode', () => {
    const defs = chromaticAberrationEffect.settings
    const def = defs.find((d) => d.key === 'direction')!
    expect(isSettingVisible(def, { ...base, mode: 'directional' }, defs)).toBe(true)
    expect(isSettingVisible(def, { ...base, mode: 'radial' }, defs)).toBe(false)
  })

  it.each(['horizontal', 'vertical', 'directional'])('%s mode shifts the center too', (mode) => {
    const img = noise(40, 40)
    const out = chromaticAberrationEffect.render(img, { ...base, mode, strength: 6 }, { scale: 1 })
    expect(px(out, 20, 20)).not.toEqual(px(img, 20, 20))
  })

  it.each(['red-cyan', 'red-blue', 'green-magenta', 'rgb'])('%s renders without touching its input', (fringe) => {
    const img = noise(30, 20)
    const before = new Uint8ClampedArray(img.data)
    const out = chromaticAberrationEffect.render(img, { ...base, fringe, strength: 20 }, { scale: 1 })
    expect(out.width).toBe(30)
    expect(img.data).toEqual(before)
  })

  it('does nothing at strength 0 without image blur', () => {
    const img = noise(20, 20)
    const out = chromaticAberrationEffect.render(img, { ...base, strength: 0 }, { scale: 1 })
    expect(out.data).toEqual(img.data)
  })

  it('shows radial-only settings only in radial mode', () => {
    const defs = chromaticAberrationEffect.settings
    for (const key of ['protect', 'falloff', 'imageBlur']) {
      const def = defs.find((d) => d.key === key)!
      expect(isSettingVisible(def, { ...base, mode: 'radial' }, defs)).toBe(true)
      expect(isSettingVisible(def, { ...base, mode: 'horizontal' }, defs)).toBe(false)
    }
    const effectBlur = defs.find((d) => d.key === 'effectBlur')!
    expect(isSettingVisible(effectBlur, { ...base, mode: 'vertical' }, defs)).toBe(true)
  })
})

import { describe, expect, it } from 'vitest'
import { createPixelBuffer } from '../engine/pixels'
import { chromaShiftEffect } from './chromaShift'
import { defaultSettings } from './settings'

function line() {
  const img = createPixelBuffer(21, 21)
  for (let p = 0; p < 21 * 21; p++) {
    const v = p % 21 === 10 || Math.floor(p / 21) === 10 ? 255 : 0
    img.data.set([v, v, v, 255], p * 4)
  }
  return img
}
const px = (img: { data: Uint8ClampedArray; width: number }, x: number, y: number) =>
  Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 3))

describe('Chroma Shift', () => {
  const base = defaultSettings(chromaShiftEffect)

  it('shifts red right and blue left at 0°', () => {
    const out = chromaShiftEffect.render(line(), { ...base, amount: 3 }, { scale: 1 })
    expect(px(out, 13, 0)).toEqual([255, 0, 0])
    expect(px(out, 7, 0)).toEqual([0, 0, 255])
  })

  it('shifts red up at 90°', () => {
    const out = chromaShiftEffect.render(line(), { ...base, amount: 3, direction: 90 }, { scale: 1 })
    expect(px(out, 0, 7)).toEqual([255, 0, 0])
    expect(px(out, 0, 13)).toEqual([0, 0, 255])
  })

  it('scales the amount for the preview', () => {
    const out = chromaShiftEffect.render(line(), { ...base, amount: 6 }, { scale: 0.5 })
    expect(px(out, 13, 0)).toEqual([255, 0, 0])
  })

  it('does nothing at amount 0', () => {
    const img = line()
    const out = chromaShiftEffect.render(img, { ...base, amount: 0 }, { scale: 1 })
    expect(out.data).toEqual(img.data)
  })

  it('hides the threshold until Highlights only is on', () => {
    const threshold = chromaShiftEffect.settings.find((s) => s.key === 'threshold')
    expect(threshold?.visibleWhen).toEqual({ key: 'highlightsOnly', equals: true })
  })
})

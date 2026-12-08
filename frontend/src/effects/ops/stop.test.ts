import { describe, expect, it } from 'vitest'
import { createPixelBuffer } from '../../engine/pixels'
import { gaussianBlur } from './blur'
import { checkStop, isRenderStopped, RenderStopped, runStoppable } from './stop'

describe('render stopping', () => {
  it('does nothing outside runStoppable', () => {
    expect(() => checkStop()).not.toThrow()
  })

  it('throws RenderStopped once asked to stop, and restores afterwards', () => {
    expect(() => runStoppable(() => true, () => checkStop())).toThrow(RenderStopped)
    expect(() => checkStop()).not.toThrow()
    expect(runStoppable(() => false, () => 42)).toBe(42)
  })

  it('stops a long helper partway through its rows', () => {
    const image = createPixelBuffer(64, 64)
    let checks = 0
    const stop = () => ++checks > 10
    let caught: unknown
    try {
      runStoppable(stop, () => gaussianBlur(image, 4))
    } catch (err) {
      caught = err
    }
    expect(isRenderStopped(caught)).toBe(true)
    // It stopped soon after being asked, not at the end of the blur.
    expect(checks).toBe(11)
  })

  it('recognises stopped renders by name too (errors lose their class across threads)', () => {
    const copy = Object.assign(new Error('Render stopped.'), { name: 'RenderStopped' })
    expect(isRenderStopped(copy)).toBe(true)
    expect(isRenderStopped(new Error('other'))).toBe(false)
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultLayer, type LayerState } from '../state/project'
import { createPixelBuffer, type PixelBuffer } from './pixels'
import { RenderStopped } from '../effects/ops/stop'
import { PreviewScheduler, SETTLE_MS } from './previewScheduler'

/**
 * A fake renderer whose renders finish only when the test says so. Each
 * result is 1 pixel tall and (opacity x 10) wide, so the test can tell which
 * request a drawn result came from.
 */
function setup() {
  const calls: { quality: string; opacity: number; finish: () => void; stopped: boolean }[] = []
  const errors: string[] = []
  const drawn: number[] = []
  const busy: boolean[] = []
  const scheduler = new PreviewScheduler({
    render: (layers, quality) =>
      new Promise<PixelBuffer>((resolve, reject) => {
        const opacity = layers[0].opacity
        calls.push({ quality, opacity, finish: () => resolve(createPixelBuffer(Math.round(opacity * 10), 1)), stopped: false })
        running = { reject }
      }),
    stopCurrent: () => {
      calls.at(-1)!.stopped = true
      running?.reject(new RenderStopped())
      return true
    },
    draw: (pixels) => drawn.push(pixels.width / 10),
    onError: (m) => errors.push(m),
    onBusyChange: (b) => busy.push(b),
  })
  let running: { reject: (e: Error) => void } | null = null
  return { scheduler, calls, drawn, busy, errors }
}

const at = (opacity: number): LayerState[] => [{ ...defaultLayer('invert'), opacity }]

/** Let pending promise callbacks run. */
const flush = () => vi.advanceTimersByTimeAsync(0)

describe('PreviewScheduler', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('renders the chosen size straight away when drafts are off', async () => {
    const { scheduler, calls, drawn } = setup()
    scheduler.reset(false)
    scheduler.request(at(0.5))
    expect(calls.map((c) => c.quality)).toEqual(['preview'])
    calls[0].finish()
    await flush()
    expect(drawn).toEqual([0.5])
  })

  it('keeps only the latest request while one is rendering', async () => {
    const { scheduler, calls, drawn } = setup()
    scheduler.reset(false)
    scheduler.request(at(0.1))
    scheduler.request(at(0.2))
    scheduler.request(at(0.3))
    calls[0].finish()
    await flush()
    // The first result was already out of date, so it was not drawn.
    expect(drawn).toEqual([])
    expect(calls.map((c) => c.opacity)).toEqual([0.1, 0.3])
    calls[1].finish()
    await flush()
    expect(drawn).toEqual([0.3])
  })

  it('draws a draft first, then the chosen size once changes stop', async () => {
    const { scheduler, calls, drawn, busy } = setup()
    scheduler.reset(true)
    scheduler.request(at(0.5))
    expect(calls.map((c) => c.quality)).toEqual(['draft'])
    calls[0].finish()
    await flush()
    expect(drawn).toEqual([0.5])

    await vi.advanceTimersByTimeAsync(SETTLE_MS - 1)
    expect(calls).toHaveLength(1)
    // Still busy: the full preview is on its way.
    expect(busy.at(-1)).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    expect(calls.map((c) => c.quality)).toEqual(['draft', 'preview'])
    calls[1].finish()
    await flush()
    expect(drawn).toEqual([0.5, 0.5])
    expect(busy.at(-1)).toBe(false)
  })

  it('waits for the slider to stop before rendering the chosen size', async () => {
    const { scheduler, calls } = setup()
    scheduler.reset(true)
    for (const opacity of [0.1, 0.2, 0.3]) {
      scheduler.request(at(opacity))
      calls.at(-1)!.finish()
      await vi.advanceTimersByTimeAsync(SETTLE_MS / 2)
    }
    expect(calls.map((c) => c.quality)).toEqual(['draft', 'draft', 'draft'])
    await vi.advanceTimersByTimeAsync(SETTLE_MS)
    expect(calls.at(-1)).toMatchObject({ quality: 'preview', opacity: 0.3 })
  })

  it('throws away results for a photo that has since been replaced', async () => {
    const { scheduler, calls, drawn } = setup()
    scheduler.reset(false)
    scheduler.request(at(0.5))
    scheduler.reset(false)
    calls[0].finish()
    await flush()
    expect(drawn).toEqual([])
  })

  it('stops a stale chosen-size render partway and starts the newer draft', async () => {
    const { scheduler, calls, drawn, errors } = setup()
    scheduler.reset(true)
    scheduler.request(at(0.1))
    calls[0].finish()
    await vi.advanceTimersByTimeAsync(SETTLE_MS)
    expect(calls[1]).toMatchObject({ quality: 'preview', opacity: 0.1 })
    // The slider moves while the big render runs.
    scheduler.request(at(0.2))
    expect(calls[1].stopped).toBe(true)
    await flush()
    expect(calls[2]).toMatchObject({ quality: 'draft', opacity: 0.2 })
    calls[2].finish()
    await flush()
    expect(drawn).toEqual([0.1, 0.2])
    // Stopping is not an error to show.
    expect(errors).toEqual([])
  })

  it('never stops drafts, so dragging always shows something', async () => {
    const { scheduler, calls } = setup()
    scheduler.reset(true)
    scheduler.request(at(0.1))
    scheduler.request(at(0.2))
    expect(calls[0].stopped).toBe(false)
  })

  it('never stops renders when drafts are off', async () => {
    const { scheduler, calls } = setup()
    scheduler.reset(false)
    scheduler.request(at(0.1))
    scheduler.request(at(0.2))
    expect(calls[0].stopped).toBe(false)
  })
})

import type { LayerState } from '../state/project'
import { isRenderStopped } from '../effects/ops/stop'
import type { PixelBuffer } from './pixels'

/** How long the layers must stay unchanged before the chosen-size preview renders. */
export const SETTLE_MS = 250

type PreviewQuality = 'draft' | 'preview'

interface Job {
  readonly layers: readonly LayerState[]
  readonly quality: PreviewQuality
}

export interface PreviewSchedulerHooks {
  /** Render the photo with these layers. */
  render: (layers: readonly LayerState[], quality: PreviewQuality) => Promise<PixelBuffer>
  /**
   * Stop the render in progress partway, so a newer one can start sooner.
   * Its promise then rejects with RenderStopped. Returns false where
   * stopping isn't supported; the render then runs to the end as before.
   */
  stopCurrent?: () => boolean
  /** Show a finished preview. */
  draw: (pixels: PixelBuffer) => void
  onError: (message: string) => void
  /** True while a preview is rendering or waiting to. */
  onBusyChange: (busy: boolean) => void
}

/**
 * Decides which previews to render, and when. No worker or DOM, so it can be
 * tested on its own; EngineClient feeds it.
 *
 * - Latest wins: while one preview renders, newer requests replace each other
 *   in a one-slot queue, so a moving slider never builds up a backlog, and a
 *   result that is already out of date is not drawn.
 * - With drafts on (previews bigger than Standard), each change renders a
 *   quick draft at once, then the chosen size once the layers have stayed the
 *   same for SETTLE_MS.
 */
export class PreviewScheduler {
  private readonly hooks: PreviewSchedulerHooks
  private drafts = false
  private running = false
  private runningQuality: PreviewQuality | null = null
  private stopRequested = false
  private queued: Job | null = null
  private latest: readonly LayerState[] | null = null
  private settleTimer: ReturnType<typeof setTimeout> | null = null
  private busy = false
  /** Bumped on reset, so results for an old photo are thrown away. */
  private generation = 0

  constructor(hooks: PreviewSchedulerHooks) {
    this.hooks = hooks
  }

  /** Forget pending work, for example when a new photo loads. */
  reset(useDrafts: boolean): void {
    // The old photo's render is pointless now.
    if (this.running) this.hooks.stopCurrent?.()
    this.drafts = useDrafts
    this.generation++
    this.queued = null
    this.latest = null
    this.clearTimer()
    this.running = false
    this.runningQuality = null
    this.updateBusy()
  }

  request(layers: readonly LayerState[]): void {
    this.latest = layers
    if (!this.drafts) {
      this.enqueue({ layers, quality: 'preview' })
      return
    }
    this.enqueue({ layers, quality: 'draft' })
    this.clearTimer()
    this.settleTimer = setTimeout(() => {
      this.settleTimer = null
      if (this.latest) this.enqueue({ layers: this.latest, quality: 'preview' })
      this.updateBusy()
    }, SETTLE_MS)
    this.updateBusy()
  }

  private enqueue(job: Job): void {
    if (this.running) {
      this.queued = job
      this.stopStale()
      return
    }
    this.run(job)
  }

  /**
   * A chosen-size render that a newer request has made stale can take
   * seconds at large sizes, so stop it partway. Drafts are quick and always
   * finish, so dragging a slider keeps showing something; and without
   * drafts (Standard and smaller) every render is quick, so none are stopped.
   */
  private stopStale(): void {
    if (this.drafts && this.runningQuality === 'preview' && !this.stopRequested) {
      this.stopRequested = this.hooks.stopCurrent?.() ?? false
    }
  }

  private run(job: Job): void {
    this.running = true
    this.runningQuality = job.quality
    this.stopRequested = false
    this.updateBusy()
    const generation = this.generation
    this.hooks
      .render(job.layers, job.quality)
      .then((pixels) => {
        // Skip drawing a result that is already out of date.
        if (generation === this.generation && this.queued === null) this.hooks.draw(pixels)
      })
      .catch((err: unknown) => {
        if (generation !== this.generation || isRenderStopped(err)) return
        this.hooks.onError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        if (generation !== this.generation) return
        this.running = false
        this.runningQuality = null
        const next = this.queued
        this.queued = null
        if (next) this.run(next)
        else this.updateBusy()
      })
  }

  private clearTimer(): void {
    if (this.settleTimer !== null) clearTimeout(this.settleTimer)
    this.settleTimer = null
  }

  private updateBusy(): void {
    const busy = this.running || this.queued !== null || this.settleTimer !== null
    if (busy !== this.busy) {
      this.busy = busy
      this.hooks.onBusyChange(busy)
    }
  }
}

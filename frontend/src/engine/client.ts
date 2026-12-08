import type { LayerState } from '../state/project'
import type { PixelBuffer } from './pixels'
import type { Quality } from './pipeline'
import { PreviewScheduler } from './previewScheduler'
import type { RenderTarget, Size, WorkerRequest, WorkerResponse } from './protocol'

type Pending = { resolve: (r: WorkerResponse) => void; reject: (e: Error) => void }

export interface EngineHooks {
  onPreview: (pixels: PixelBuffer) => void
  onError: (message: string) => void
  /** True while a preview is rendering or about to. */
  onPreviewBusy: (busy: boolean) => void
}

/**
 * Main-thread handle to the effect worker. Which previews to render, and
 * when, is decided by PreviewScheduler (latest wins, drafts while sliders
 * move).
 */
export class EngineClient {
  private readonly worker: Worker
  private nextId = 1
  private readonly pending = new Map<number, Pending>()
  private readonly scheduler: PreviewScheduler

  constructor(hooks: EngineHooks) {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const res = event.data
      const p = this.pending.get(res.id)
      if (!p) return
      this.pending.delete(res.id)
      if (res.type === 'error') p.reject(new Error(res.message))
      else p.resolve(res)
    }
    this.worker.onerror = (event) => {
      event.preventDefault()
      hooks.onError('The image processor stopped unexpectedly. Please reload the page.')
    }
    this.scheduler = new PreviewScheduler({
      render: (layers, quality) => this.renderPixels(layers, quality),
      draw: hooks.onPreview,
      onError: hooks.onError,
      onBusyChange: hooks.onPreviewBusy,
    })
  }

  private send(req: WorkerRequest, transfer: Transferable[] = []): Promise<WorkerResponse> {
    return new Promise((resolve, reject) => {
      this.pending.set(req.id, { resolve, reject })
      this.worker.postMessage(req, transfer)
    })
  }

  /**
   * Hand a decoded photo to the worker, with the preview size to edit at and
   * an optional smaller draft size for quick feedback while sliders move.
   * The bitmap is transferred, not copied.
   */
  async load(bitmap: ImageBitmap, preview: Size, draft: Size | null): Promise<void> {
    this.scheduler.reset(draft !== null)
    await this.send({ type: 'load', id: this.nextId++, bitmap, preview, draft }, [bitmap])
  }

  /** Ask for a new preview. Superseded requests are dropped. */
  requestPreview(layers: readonly LayerState[]): void {
    this.scheduler.request(layers)
  }

  private async renderPixels(layers: readonly LayerState[], quality: Quality): Promise<PixelBuffer> {
    const res = await this.send({
      type: 'render',
      id: this.nextId++,
      quality,
      layers,
      target: { kind: 'composite' },
      output: 'pixels',
    })
    if (res.type !== 'pixels') throw new Error('Unexpected response from the image processor.')
    return { width: res.width, height: res.height, data: res.data }
  }

  /** Render at full resolution and return a PNG. */
  async exportPng(layers: readonly LayerState[], target: RenderTarget): Promise<Blob> {
    const res = await this.send({ type: 'render', id: this.nextId++, quality: 'full', layers, target, output: 'png' })
    if (res.type !== 'png') throw new Error('Unexpected response from the image processor.')
    return res.blob
  }

  dispose(): void {
    this.scheduler.reset(false)
    this.worker.terminate()
    for (const p of this.pending.values()) p.reject(new Error('Image processor closed.'))
    this.pending.clear()
  }
}

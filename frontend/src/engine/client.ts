import type { LayerState } from '../state/project'
import type { PixelBuffer } from './pixels'
import type { RenderTarget, WorkerRequest, WorkerResponse } from './protocol'

type Pending = { resolve: (r: WorkerResponse) => void; reject: (e: Error) => void }

/**
 * Main-thread handle to the effect worker. Previews are "latest wins": while
 * one preview renders, newer requests replace each other in a one-slot queue,
 * so dragging a slider never builds up a backlog.
 */
export class EngineClient {
  private readonly worker: Worker
  private nextId = 1
  private readonly pending = new Map<number, Pending>()
  private previewBusy = false
  private queuedPreview: readonly LayerState[] | null = null
  private readonly onPreview: (pixels: PixelBuffer) => void
  private readonly onError: (message: string) => void

  constructor(onPreview: (pixels: PixelBuffer) => void, onError: (message: string) => void) {
    this.onPreview = onPreview
    this.onError = onError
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
      this.onError('The image processor stopped unexpectedly. Please reload the page.')
    }
  }

  private send(req: WorkerRequest, transfer: Transferable[] = []): Promise<WorkerResponse> {
    return new Promise((resolve, reject) => {
      this.pending.set(req.id, { resolve, reject })
      this.worker.postMessage(req, transfer)
    })
  }

  /** Hand a decoded photo to the worker. The bitmap is transferred, not copied. */
  async load(bitmap: ImageBitmap, previewWidth: number, previewHeight: number): Promise<void> {
    this.queuedPreview = null
    await this.send({ type: 'load', id: this.nextId++, bitmap, previewWidth, previewHeight }, [bitmap])
  }

  /** Ask for a new preview. Superseded requests are dropped. */
  requestPreview(layers: readonly LayerState[]): void {
    if (this.previewBusy) {
      this.queuedPreview = layers
      return
    }
    this.previewBusy = true
    this.send({
      type: 'render',
      id: this.nextId++,
      quality: 'preview',
      layers,
      target: { kind: 'composite' },
      output: 'pixels',
    })
      .then((res) => {
        // Skip drawing a result that is already out of date.
        if (res.type === 'pixels' && this.queuedPreview === null) {
          this.onPreview({ width: res.width, height: res.height, data: res.data })
        }
      })
      .catch((err: Error) => this.onError(err.message))
      .finally(() => {
        this.previewBusy = false
        const next = this.queuedPreview
        this.queuedPreview = null
        if (next) this.requestPreview(next)
      })
  }

  /** Render at full resolution and return a PNG. */
  async exportPng(layers: readonly LayerState[], target: RenderTarget): Promise<Blob> {
    const res = await this.send({ type: 'render', id: this.nextId++, quality: 'full', layers, target, output: 'png' })
    if (res.type !== 'png') throw new Error('Unexpected response from the image processor.')
    return res.blob
  }

  dispose(): void {
    this.worker.terminate()
    for (const p of this.pending.values()) p.reject(new Error('Image processor closed.'))
    this.pending.clear()
  }
}

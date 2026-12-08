/// <reference lib="webworker" />
/**
 * Runs effects off the main thread so the page stays responsive. Holds the
 * decoded photo in memory; nothing is ever sent over the network.
 */
import { Pipeline } from './pipeline'
import { clonePixelBuffer, type PixelBuffer } from './pixels'
import type { Size, WorkerRequest, WorkerResponse } from './protocol'

interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void
}
const scope = self as unknown as WorkerScope

let pipeline: Pipeline | null = null

function readPixels(bitmap: ImageBitmap, width: number, height: number): PixelBuffer {
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('This browser cannot process images in the background.')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, width, height)
  const image = ctx.getImageData(0, 0, width, height)
  return { width, height, data: image.data }
}

async function toPng(pixels: PixelBuffer): Promise<Blob> {
  const canvas = new OffscreenCanvas(pixels.width, pixels.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser cannot create PNG files in the background.')
  ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height), 0, 0)
  return canvas.convertToBlob({ type: 'image/png' })
}

async function handle(req: WorkerRequest): Promise<void> {
  if (req.type === 'load') {
    // Drop the old photo first, so two are never held at once.
    pipeline = null
    const { bitmap } = req
    const full = readPixels(bitmap, bitmap.width, bitmap.height)
    // A preview the size of the photo shares its pixels instead of copying them.
    const sameAsFull = (s: Size) => s.width === bitmap.width && s.height === bitmap.height
    const preview = sameAsFull(req.preview) ? full : readPixels(bitmap, req.preview.width, req.preview.height)
    const draft = req.draft ? readPixels(bitmap, req.draft.width, req.draft.height) : undefined
    bitmap.close()
    pipeline = new Pipeline(full, preview, { draft })
    scope.postMessage({ type: 'loaded', id: req.id })
    return
  }

  if (!pipeline) throw new Error('No photo loaded.')
  let result: PixelBuffer
  if (req.target.kind === 'layer') {
    const effectId = req.target.effectId
    const layer = req.layers.find((l) => l.effectId === effectId)
    if (!layer) throw new Error(`No layer for effect "${effectId}".`)
    // Copy: the cached buffer must stay usable after we hand this one off.
    result = clonePixelBuffer(pipeline.renderLayer(layer, req.quality))
  } else {
    result = pipeline.renderComposite(req.layers, req.quality)
  }

  if (req.output === 'png') {
    scope.postMessage({ type: 'png', id: req.id, blob: await toPng(result) })
  } else {
    const { width, height, data } = result
    scope.postMessage({ type: 'pixels', id: req.id, width, height, data }, [data.buffer])
  }
}

scope.onmessage = (event) => {
  const req = event.data
  handle(req).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err)
    scope.postMessage({ type: 'error', id: req.id, message })
  })
}

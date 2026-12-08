import type { LayerState } from '../state/project'
import type { Quality } from './pipeline'

/** What to render: the photo with all enabled layers, or one layer alone. */
export type RenderTarget = { kind: 'composite' } | { kind: 'layer'; effectId: string }

export type WorkerRequest =
  | { type: 'load'; id: number; bitmap: ImageBitmap; previewWidth: number; previewHeight: number }
  | {
      type: 'render'
      id: number
      quality: Quality
      layers: readonly LayerState[]
      target: RenderTarget
      /** `pixels` for showing on screen, `png` for a download. */
      output: 'pixels' | 'png'
    }

export type WorkerResponse =
  | { type: 'loaded'; id: number }
  | { type: 'pixels'; id: number; width: number; height: number; data: Uint8ClampedArray }
  | { type: 'png'; id: number; blob: Blob }
  | { type: 'error'; id: number; message: string }

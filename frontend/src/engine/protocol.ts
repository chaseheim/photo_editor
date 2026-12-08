import type { LayerState } from '../state/project'
import type { Quality } from './pipeline'

export interface Size {
  readonly width: number
  readonly height: number
}

/** What to render: the photo with all enabled layers, or one layer alone. */
export type RenderTarget = { kind: 'composite' } | { kind: 'layer'; effectId: string }

export type WorkerRequest =
  | {
      /**
       * Sent once, when cross-origin isolation allows shared memory. Slot 0
       * holds a request id: every render with an id up to it should stop.
       */
      type: 'init'
      id: number
      stopBefore: Int32Array
    }
  | {
      type: 'load'
      id: number
      bitmap: ImageBitmap
      /** Size of the chosen preview. The same as the bitmap for Full resolution. */
      preview: Size
      /** Size of the quick draft shown while sliders move, or null for none. */
      draft: Size | null
    }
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
  | { type: 'ok'; id: number }
  | { type: 'stopped'; id: number }
  | { type: 'pixels'; id: number; width: number; height: number; data: Uint8ClampedArray }
  | { type: 'png'; id: number; blob: Blob }
  | { type: 'error'; id: number; message: string }

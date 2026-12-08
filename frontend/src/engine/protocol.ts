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
  | { type: 'loaded'; id: number }
  | { type: 'pixels'; id: number; width: number; height: number; data: Uint8ClampedArray }
  | { type: 'png'; id: number; blob: Blob }
  | { type: 'error'; id: number; message: string }

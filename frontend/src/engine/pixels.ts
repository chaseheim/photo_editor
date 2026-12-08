/**
 * A plain RGBA pixel buffer. Mirrors the shape of the DOM's ImageData but has
 * no DOM dependency, so effect code and the pipeline can run (and be tested)
 * anywhere: in a Web Worker, on the main thread, or in Node under Vitest.
 */
export interface PixelBuffer {
  readonly width: number
  readonly height: number
  /** RGBA, 4 bytes per pixel, row-major, length = width * height * 4. */
  readonly data: Uint8ClampedArray
}

export function createPixelBuffer(width: number, height: number): PixelBuffer {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new RangeError(`Invalid pixel buffer size ${width}x${height}`)
  }
  return { width, height, data: new Uint8ClampedArray(width * height * 4) }
}

export function clonePixelBuffer(src: PixelBuffer): PixelBuffer {
  return { width: src.width, height: src.height, data: new Uint8ClampedArray(src.data) }
}

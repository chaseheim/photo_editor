import { useEffect, useRef } from 'react'
import type { PixelBuffer } from '../engine/pixels'

/** Draws the latest preview pixels. */
export function PreviewCanvas({ pixels }: { pixels: PixelBuffer }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    canvas.width = pixels.width
    canvas.height = pixels.height
    ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height), 0, 0)
  }, [pixels])
  return <canvas ref={ref} className="preview" aria-label="Preview of the photo with effects" />
}

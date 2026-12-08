import { fitWithin, PREVIEW_MAX_SIDE } from './sizing'

/**
 * The preview sizes a user can pick when opening a photo. Pure logic only:
 * the dialog, User Settings and the open flow all read from here.
 */

export type PreviewSizeId = 'fast' | 'standard' | 'detailed' | 'high' | 'full'

export interface PreviewSizeOption {
  readonly id: PreviewSizeId
  readonly label: string
  /** Longest side of the preview in pixels; `null` means the photo's own size. */
  readonly maxSide: number | null
  /** One-line explanation shown with the option. */
  readonly description: string
}

/** Smallest to largest. */
export const PREVIEW_SIZES: readonly PreviewSizeOption[] = [
  {
    id: 'fast',
    label: 'Fast',
    maxSide: 720,
    description: 'Quickest sliders. Fine detail and thin lines may look softer than the export.',
  },
  {
    id: 'standard',
    label: 'Standard',
    maxSide: PREVIEW_MAX_SIDE,
    description: 'A good balance of speed and detail.',
  },
  {
    id: 'detailed',
    label: 'Detailed',
    maxSide: 2048,
    description: 'Sharper preview, closer to the export. Sliders may lag slightly on big effects.',
  },
  {
    id: 'high',
    label: 'High',
    maxSide: 4096,
    description: 'Near-final detail. Expect noticeable lag on slow effects such as Halftone and Blur.',
  },
  {
    id: 'full',
    label: 'Full resolution',
    maxSide: null,
    description: 'Edits the real pixels, so the preview matches the export exactly.',
  },
]

export const DEFAULT_PREVIEW_SIZE: PreviewSizeId = 'standard'

/** Photos over this many megapixels get a lag warning on High. */
const HIGH_WARNING_MEGAPIXELS = 8

/** Full resolution on photos over this many megapixels warns that effects take seconds. */
const SLOW_FULL_MEGAPIXELS = 12

/** Bytes for one RGBA layer: 4 bytes per pixel. */
const BYTES_PER_PIXEL = 4

export function isPreviewSizeId(value: unknown): value is PreviewSizeId {
  return PREVIEW_SIZES.some((o) => o.id === value)
}

export function getPreviewSize(id: PreviewSizeId): PreviewSizeOption {
  return PREVIEW_SIZES.find((o) => o.id === id) ?? PREVIEW_SIZES[1]
}

/** Preview dimensions for one option on a photo of the given size. Never larger than the photo. */
export function previewDimensions(
  photoWidth: number,
  photoHeight: number,
  id: PreviewSizeId,
): { width: number; height: number } {
  const { maxSide } = getPreviewSize(id)
  return maxSide === null ? { width: photoWidth, height: photoHeight } : fitWithin(photoWidth, photoHeight, maxSide)
}

/** Memory one effect layer takes at this size, in bytes. */
export function layerBytes(width: number, height: number): number {
  return width * height * BYTES_PER_PIXEL
}

/** "96 MB", "4.2 MB", "880 KB": decimal units, matching how file sizes are shown. */
export function formatBytes(bytes: number): string {
  if (bytes >= 10_000_000) return `${Math.round(bytes / 1_000_000)} MB`
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1_000))} KB`
}

export function megapixels(width: number, height: number): number {
  return (width * height) / 1_000_000
}

/** "24 MP", "2.1 MP", "0.7 MP" */
export function formatMegapixels(width: number, height: number): string {
  const mp = megapixels(width, height)
  return mp >= 10 ? `${Math.round(mp)} MP` : `${mp.toFixed(1)} MP`
}

/** Says whether the browser can draw a canvas of this size. */
export type CanvasFits = (width: number, height: number) => boolean

export interface PreviewSizeChoice {
  readonly option: PreviewSizeOption
  readonly width: number
  readonly height: number
  readonly bytesPerLayer: number
  /** A caution shown under the option, if any. */
  readonly warning: string | null
  /** Why the option can't be picked in this browser, if it can't. */
  readonly disabledReason: string | null
}

/**
 * The options that make sense for this photo, smallest first. Options at or
 * above the photo's own size would just be the full photo, so they are left
 * out and Full resolution stands for them. Options the browser can't draw are
 * kept but disabled, with the reason.
 */
export function previewChoices(photoWidth: number, photoHeight: number, fits: CanvasFits): PreviewSizeChoice[] {
  const longest = Math.max(photoWidth, photoHeight)
  const mp = megapixels(photoWidth, photoHeight)
  const choices: PreviewSizeChoice[] = []
  for (const option of PREVIEW_SIZES) {
    if (option.maxSide !== null && option.maxSide >= longest) continue
    const { width, height } = previewDimensions(photoWidth, photoHeight, option.id)
    const bytes = layerBytes(width, height)
    choices.push({
      option,
      width,
      height,
      bytesPerLayer: bytes,
      warning: warningFor(option.id, mp, bytes),
      disabledReason: fits(width, height)
        ? null
        : `This browser can't draw images this large (${formatMegapixels(width, height)}).`,
    })
  }
  return choices
}

function warningFor(id: PreviewSizeId, photoMegapixels: number, bytes: number): string | null {
  if (id === 'high' && photoMegapixels > HIGH_WARNING_MEGAPIXELS) {
    return `Each effect uses about ${formatBytes(bytes)} of memory. Sliders will lag on slow effects.`
  }
  if (id === 'full') {
    const slow =
      photoMegapixels > SLOW_FULL_MEGAPIXELS
        ? 'Slow and memory heavy. On this photo some effects take several seconds to update'
        : 'Slower and more memory heavy than a scaled preview. Effects update less smoothly'
    return `${slow}, and each effect uses about ${formatBytes(bytes)} of memory. Several effects at once can crash the tab, especially on phones. Proceed with caution.`
  }
  return null
}

/** True when the photo is big enough that the sizes really differ, so asking is worthwhile. */
export function shouldAskPreviewSize(photoWidth: number, photoHeight: number): boolean {
  return Math.max(photoWidth, photoHeight) > PREVIEW_MAX_SIDE
}

export interface ResolvedPreviewSize {
  readonly id: PreviewSizeId
  readonly width: number
  readonly height: number
  /** True when the wanted size didn't work in this browser and a smaller one was used. */
  readonly reduced: boolean
}

/**
 * Turn a wanted size into the one actually used for this photo: an option
 * above the photo's size becomes Full resolution, and an option the browser
 * can't draw falls back to the largest smaller one that it can.
 */
export function resolvePreviewSize(
  photoWidth: number,
  photoHeight: number,
  wanted: PreviewSizeId,
  fits: CanvasFits,
): ResolvedPreviewSize {
  const choices = previewChoices(photoWidth, photoHeight, fits)
  const wantedIndex = PREVIEW_SIZES.findIndex((o) => o.id === wanted)
  // The wanted option, or Full resolution if it was folded into it.
  const target =
    choices.find((c) => c.option.id === wanted) ??
    choices.find((c) => PREVIEW_SIZES.indexOf(c.option) >= wantedIndex) ??
    choices[choices.length - 1]
  const usable = choices.filter((c) => c.disabledReason === null && c.bytesPerLayer <= target.bytesPerLayer)
  const pick = usable[usable.length - 1] ?? choices[0]
  return { id: pick.option.id, width: pick.width, height: pick.height, reduced: pick !== target }
}

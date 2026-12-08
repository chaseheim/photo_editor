import { MAX_MEGAPIXELS } from './sizing'

/** Largest file accepted, in megabytes. */
export const MAX_FILE_MB = 50

/** Formats the browser can decode itself. HEIC only decodes in Safari. */
const ACCEPTED: Readonly<Record<string, readonly string[]>> = {
  'image/jpeg': ['jpg', 'jpeg', 'jfif'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'image/avif': ['avif'],
  'image/gif': ['gif'],
  'image/bmp': ['bmp'],
  'image/heic': ['heic'],
  'image/heif': ['heif'],
}

/** Value for the file input's `accept` attribute. */
export const ACCEPT_ATTRIBUTE = [
  ...Object.keys(ACCEPTED),
  ...Object.values(ACCEPTED).flat().map((ext) => `.${ext}`),
].join(',')

export const FORMATS_LABEL = 'JPEG, PNG, WebP, AVIF, GIF or BMP'

export type FileCheck = { ok: true } | { ok: false; message: string }

/** Check a file's type and size before trying to decode it. */
export function checkFile(file: { name: string; type: string; size: number }): FileCheck {
  const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : ''
  // Some systems report an empty type, so fall back to the extension.
  const typeOk = file.type ? file.type in ACCEPTED : Object.values(ACCEPTED).some((exts) => exts.includes(ext))
  if (!typeOk) {
    return { ok: false, message: `That file isn't a supported image. Please choose a ${FORMATS_LABEL} file.` }
  }
  if (file.size === 0) return { ok: false, message: 'That file is empty.' }
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    return { ok: false, message: `That file is larger than ${MAX_FILE_MB} MB. Please choose a smaller image.` }
  }
  return { ok: true }
}

/** Check decoded dimensions, which the file size alone can't tell us. */
export function checkDimensions(width: number, height: number): FileCheck {
  if (width * height > MAX_MEGAPIXELS * 1_000_000) {
    return {
      ok: false,
      message: `That image is ${((width * height) / 1_000_000).toFixed(0)} megapixels. The limit is ${MAX_MEGAPIXELS}.`,
    }
  }
  return { ok: true }
}

export function isHeic(file: { name: string; type: string }): boolean {
  return /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)
}

import { describe, expect, it } from 'vitest'
import { checkDimensions, checkFile, isHeic, MAX_FILE_MB } from './validateFile'

describe('checkFile', () => {
  it('accepts common web image types', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif', 'image/bmp']) {
      expect(checkFile({ name: 'a', type, size: 10 })).toEqual({ ok: true })
    }
  })
  it('falls back to the extension when the type is missing', () => {
    expect(checkFile({ name: 'photo.JPG', type: '', size: 10 }).ok).toBe(true)
    expect(checkFile({ name: 'notes.txt', type: '', size: 10 }).ok).toBe(false)
  })
  it('rejects other types, empty files and large files', () => {
    expect(checkFile({ name: 'a.pdf', type: 'application/pdf', size: 10 }).ok).toBe(false)
    expect(checkFile({ name: 'a.png', type: 'image/png', size: 0 }).ok).toBe(false)
    expect(checkFile({ name: 'a.png', type: 'image/png', size: MAX_FILE_MB * 1024 * 1024 + 1 }).ok).toBe(false)
  })
})

describe('checkDimensions', () => {
  it('limits megapixels', () => {
    expect(checkDimensions(6000, 4000).ok).toBe(true)
    expect(checkDimensions(10000, 10000).ok).toBe(false)
  })
})

describe('isHeic', () => {
  it('detects HEIC by type or name', () => {
    expect(isHeic({ name: 'IMG_1.HEIC', type: '' })).toBe(true)
    expect(isHeic({ name: 'x', type: 'image/heif' })).toBe(true)
    expect(isHeic({ name: 'x.jpg', type: 'image/jpeg' })).toBe(false)
  })
})

import { checkDimensions, FORMATS_LABEL, isHeic } from './validateFile'

/**
 * Decode a photo in the browser, with phone camera rotation (EXIF
 * orientation) applied. The file is read locally and never uploaded.
 */
export async function decodeImage(file: File): Promise<ImageBitmap> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    if (isHeic(file)) {
      throw new Error(
        "This browser can't open HEIC photos (only Safari can). Please export the photo as JPEG or PNG first.",
      )
    }
    throw new Error(`That image couldn't be opened. It may be damaged. Please try a ${FORMATS_LABEL} file.`)
  }
  const dims = checkDimensions(bitmap.width, bitmap.height)
  if (!dims.ok) {
    bitmap.close()
    throw new Error(dims.message)
  }
  return bitmap
}

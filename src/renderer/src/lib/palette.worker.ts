import { palette } from '../../../core/artwork'

// Palette-only backgrounds do not need to retain a full decoded theme image.
self.onmessage = async ({ data: src }: MessageEvent<string>) => {
  try {
    const url = new URL(src)
    if (url.protocol !== 'light:' || url.host !== 'theme') throw new Error()
    const response = await fetch(url, { credentials: 'omit', redirect: 'error' })
    if (!response.ok) throw new Error()
    const bitmap = await createImageBitmap(await response.blob())
    try {
      const g = new OffscreenCanvas(64, 64).getContext('2d', { willReadFrequently: true })!
      g.drawImage(bitmap, 0, 0, 64, 64)
      self.postMessage(palette(g.getImageData(0, 0, 64, 64).data))
    } finally {
      bitmap.close()
    }
  } catch {
    self.postMessage(null)
  }
}

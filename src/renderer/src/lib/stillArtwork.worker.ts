import { render, filters } from './artwork'
import type { Still } from './stillArtwork'

const pen = (w: number, h: number) =>
  new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!

self.onmessage = ({ data }: MessageEvent<Still>) => {
  try {
    const { width, height, maskWidth, maskHeight, colors, pair, settings, base, fg, dialog } = data
    const raw = pen(width, height), out = pen(width, height)
    render(raw, { colors, pair }, settings, 0)
    filters(raw, out, pen(maskWidth, maskHeight), settings, base, fg, dialog)
    const image = out.getImageData(0, 0, width, height)
    self.postMessage(image, { transfer: [image.data.buffer] })
  } catch {
    self.postMessage(null)
  }
}

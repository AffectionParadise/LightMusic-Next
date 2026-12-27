import { render, filters } from './artwork'
import type { Still } from './stillArtwork'

const pen = (w: number, h: number) =>
  new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!

function createPainter(job: Still) {
  const { width, height, maskWidth, maskHeight, colors, pair, settings, base, fg, dialog } = job
  const raw = pen(width, height), out = pen(width, height), mask = pen(maskWidth, maskHeight)
  return (time: number) => {
    render(raw, { colors, pair }, settings, time)
    filters(raw, out, mask, settings, base, fg, dialog)
    return out.getImageData(0, 0, width, height)
  }
}

let paint: ReturnType<typeof createPainter> | undefined
self.onmessage = ({ data }: MessageEvent<(Still & { time: number }) | number>) => {
  try {
    if (typeof data !== 'number') paint = createPainter(data)
    if (!paint) return self.postMessage(null)
    const image = paint(typeof data === 'number' ? data : data.time)
    self.postMessage(image, { transfer: [image.data.buffer] })
  } catch {
    self.postMessage(null)
  }
}

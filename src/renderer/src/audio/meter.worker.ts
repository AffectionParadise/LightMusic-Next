import { estimateMusic } from '../../../core/musicFeatures'
import { measureAudio } from '../../../core/loudness'
self.onmessage = (event: MessageEvent<Float32Array[]>) => {
  try {
    const blocks: number[] = []
    const result = measureAudio(event.data, blocks)
    self.postMessage({ ...result, ...estimateMusic(event.data[0]), blocks })
  } catch {
    self.postMessage(null)
  }
}

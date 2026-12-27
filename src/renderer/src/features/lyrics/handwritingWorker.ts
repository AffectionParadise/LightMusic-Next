import { StrokesJob } from '../../../../../third-party/folia/inference/src/services/analysis/strokesWgsl/strokesJob'
import { SERIAL_PACING } from '../../../../../third-party/folia/inference/src/services/analysis/gpuSlices'
import { penPaths, type GlyphInput } from '../../../../core/handwriting'
import { buildFontStrokesGlyph } from '../../../../../third-party/folia/inference/src/services/fontStrokes/fontStrokesOutline'

let job: StrokesJob | undefined
async function run({ weights, glyphs }: { weights?: Uint8Array[]; glyphs: GlyphInput[] }) {
  if (weights) {
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
    if (!adapter || adapter.info?.isFallbackAdapter) throw Error('No adapter')
    const half = adapter.features.has('shader-f16')
    const device = await adapter.requestDevice({ requiredFeatures: half ? ['shader-f16'] : [] })
    void device.lost.then(() => self.postMessage(null))
    device.onuncapturederror = () => self.postMessage(null)
    job = await StrokesJob.create(device, weights[0], weights[1], half)
  }
  if (!job) throw Error('No model')
  const results = await job.run(glyphs.map(g => g.img), SERIAL_PACING)
  return results.map(({ pens, owner }, i) => {
    const grid = glyphs[i]
    const paths = penPaths(pens, owner, grid)
    return { key: grid.key, paths, glyph: paths.length ? buildFontStrokesGlyph(owner, pens, grid) : undefined }
  })
}
self.onmessage = ({ data }) => { void run(data).then(result => self.postMessage(result), () => self.postMessage(null)) }

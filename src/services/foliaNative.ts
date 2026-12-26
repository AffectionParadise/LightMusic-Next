import { createRequire } from 'node:module'
import { join } from 'node:path'
import { availableParallelism } from 'node:os'
import { writeFileSync } from 'node:fs'
import { analyzeMix } from '../core/mixAnalysis'
import { beats } from './mixModels'
import { verified } from './mixCatalog'
import { mixSnapshot, stemSamples, stemWindow, summarizeStems, windowSamples,
  type FoliaFeatures } from '../core/foliaAnalysis'

type Tensor = { data: Float32Array; dims: number[] }
type Model = { run(inputs: Tensor[]): Promise<Tensor[]>; release(): void }
type Load = (path: string, options: { threads: number; scratchDir: string }) => Model
type Input = { dir: string; temp: string; pcm: Int16Array; task: 'beat' | 'stems' }

async function infer({ dir, pcm, task, temp }: Input): Promise<FoliaFeatures | undefined> {
  const api = createRequire(import.meta.url)('./mnn/mnn.cjs') as { loadBeatThis: Load; loadHtdemucs: Load; preferFastCores(): number }
  const file = join(temp, 'weights.bin')
  writeFileSync(file, await verified(dir, task === 'beat' ? 5 : 4))
  const load = task === 'beat' ? api.loadBeatThis : api.loadHtdemucs
  // Only the isolated utility process opts into fast cores on hybrid Windows machines.
  // Reserve capacity for playback. Large thread pools cost more than they save per window.
  const cores = api.preferFastCores() || availableParallelism()
  const threads = Math.max(1, Math.min(4, Math.floor(cores / 2)))
  const model = load(file, { threads, scratchDir: temp })
  try {
    if (task === 'beat') {
      const mono = new Float32Array(Math.floor(pcm.length / 4))
      for (let i = 0; i < mono.length; i++) mono[i] = (pcm[4*i] + pcm[4*i+1] + pcm[4*i+2] + pcm[4*i+3]) / 131072
      const features = analyzeMix(mono, 22050)
      await beats(async (_, data) => {
        const [beat, downbeat] = await model.run([{ data, dims: [1500, 128] }])
        if (![beat, downbeat].every(t => t?.data.length === 1500 && t.data.every(Number.isFinite))) throw Error('Bad beat logits')
        return { beat, downbeat }
      }, dir, mono, features, true)
      features.beatProvider = 'MNN'
      return mixSnapshot(features, true)
    }
    const n = stemSamples
    for (let start = 0; start < pcm.length / 2; start += windowSamples) {
      const input = stemWindow(pcm, start)
      const x = new Float32Array(2 * n)
      for (let i = 0; i < n; i++) {
        x[i] = input.pcm[2 * i] / 32768
        x[n + i] = input.pcm[2 * i + 1] / 32768
      }
      const [{ data, dims }] = await model.run([{ data: x, dims: [1, 2, n] }])
      if (dims.join() !== [1, 4, 2, n].join() || data.length !== 8 * n || !data.every(Number.isFinite)) throw Error('Invalid output')
      const mono = (j: number) => data.subarray(j, j + n).map((v, i) => (v + data[j + n + i]) / 2)
      const summary = summarizeStems(mono(0), mono(6 * n), input.samples)
      process.parentPort.postMessage({ start, summary })
    }
  } finally { model.release() }
}

process.parentPort?.once('message', ({ data }) => {
  void infer(data).then(result => {
    if (data.task === 'beat') process.parentPort.postMessage(result ?? null)
  }).catch(() => process.exit(1))
})

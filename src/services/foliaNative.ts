import { createRequire } from 'node:module'
import { join } from 'node:path'
import { availableParallelism, constants, freemem, getPriority, setPriority } from 'node:os'
import { writeFileSync } from 'node:fs'
import { mixBlock } from '../core/stemMixer'
import { analyzeMix } from '../core/mixAnalysis'
import { beats } from './mixModels'
import { verified } from './mixCatalog'
import { mixSnapshot, nativeStemPlan, stemSamples, stemWindow, summarizeStems, windowSamples,
  type FoliaFeatures, type StemInput } from '../core/foliaAnalysis'

type Tensor = { data: Float32Array; dims: number[] }
type Model = { clone(): Model; run(inputs: Tensor[]): Promise<Tensor[]>; release(): void }
type Load = (path: string, options: { threads: number; scratchDir: string }) => Model
type Input = { dir: string; temp: string; pcm: Int16Array; task: 'beat' | 'stems' | 'live' }
type LiveInput = { part: StemInput; index: number; count: number }

// A live session and a full scan must feed exactly the same stereo samples to the graph.
function separator(model: Model) {
  const n = stemSamples, x = new Float32Array(2 * n)
  return async ({ pcm }: StemInput) => {
    if (pcm.length !== 2 * n) throw Error('Invalid window')
    for (let i = 0; i < n; i++) {
      x[i] = pcm[2 * i] / 32768
      x[n + i] = pcm[2 * i + 1] / 32768
    }
    const [{ data, dims }] = await model.run([{ data: x, dims: [1, 2, n] }])
    if (dims.join() !== [1, 4, 2, n].join() || data.length !== 8 * n) throw Error('Invalid shape')
    for (let i = 0; i < data.length; i++) if (!Number.isFinite(data[i])) throw Error('Invalid output')
    return data
  }
}

// A single descheduled CPU lane stalls the whole synchronous inference. Give
// only the live utility a small boost during each bounded inference. Leave
// smaller hosts, custom priorities, background scans and idle periods alone.
function boostLiveInference() {
  if (process.platform !== 'win32' || process.type !== 'utility' || availableParallelism() < 12) return
  const { PRIORITY_NORMAL, PRIORITY_ABOVE_NORMAL } = constants.priority
  try {
    if (getPriority() !== PRIORITY_NORMAL) return
    setPriority(0, PRIORITY_ABOVE_NORMAL)
    return () => {
      try { if (getPriority() === PRIORITY_ABOVE_NORMAL) setPriority(0, PRIORITY_NORMAL) }
      catch { /* best effort in a short-lived utility */ }
    }
  } catch { /* the OS may disallow changing priority */ }
}

async function live(model: Model): Promise<never> {
  const separate = separator(model)
  const port = process.parentPort
  port.postMessage('ready')
  for (;;) {
    const { part, index, count } = await new Promise<LiveInput>(resolve =>
      port.once('message', event => resolve(event.data)))
    // A delayed delivery can also mean a near-empty queue.
    const restore = boostLiveInference()
    let data: Float32Array
    try { data = await separate(part) } finally { restore?.() }
    const stems = [0, 1, 3].map(source => {
      const start = source * 2 * stemSamples
      return { left: data.subarray(start, start + stemSamples), right: data.subarray(start + stemSamples, start + 2 * stemSamples) }
    })
    port.postMessage(mixBlock(index, part.pcm, part.samples, count, stems))
  }
}

async function infer({ dir, pcm, task, temp }: Input): Promise<FoliaFeatures | undefined> {
  const api = createRequire(import.meta.url)('./mnn/mnn.cjs') as { loadBeatThis: Load; loadHtdemucs: Load }
  const file = join(temp, 'weights.bin')
  writeFileSync(file, await verified(dir, task === 'beat' ? 5 : 4))
  const load = task === 'beat' ? api.loadBeatThis : api.loadHtdemucs
  // Under contention a fixed set of P-cores can starve MNN's synchronous thread pool.
  // Let the OS place these threads, reserving spare capacity on smaller machines.
  const { instances, threads } = nativeStemPlan(task === 'stems' ? pcm.length / 2 : 0, availableParallelism(), freemem())
  const model = load(file, { threads, scratchDir: temp })
  const models = [model]
  try {
    if (task === 'live') return await live(model)
    if (task === 'beat') {
      const mono = new Float32Array(Math.floor(pcm.length / 4))
      for (let i = 0; i < mono.length; i++) mono[i] = (pcm[4*i] + pcm[4*i+1] + pcm[4*i+2] + pcm[4*i+3]) / 131072
      const features = analyzeMix(mono, 22050)
      let completed = 0
      await beats(async (_, data) => {
        const [beat, downbeat] = await model.run([{ data, dims: [1500, 128] }])
        if (![beat, downbeat].every(t => t?.data.length === 1500 && t.data.every(Number.isFinite))) throw Error('Bad beat logits')
        process.parentPort.postMessage(++completed)
        return { beat, downbeat }
      }, dir, mono, features, true)
      features.beatProvider = 'MNN'
      return mixSnapshot(features, true)
    }
    // Clone only before the first run. The replicas share immutable weights, never
    // activations. Keep the original alive until all in-flight clones are done.
    while (models.length < instances && freemem() >= 4 * 1024 ** 3) {
      try { models.push(model.clone()) } catch { break }
    }
    const separate = models.map(separator), n = stemSamples
    const drum = new Float32Array(n), voice = new Float32Array(n)
    for (let base = 0; base < pcm.length / 2; base += models.length * windowSamples) {
      // Native handles cannot be released while another Koffi call is in flight.
      // Make a bounded batch and publish only in sample order, including the short tail.
      const batch = await Promise.allSettled(separate.map(async (run, lane) => {
        const start = base + lane * windowSamples
        if (start >= pcm.length / 2) return
        const input = stemWindow(pcm, start)
        const data = await run(input)
        for (let i = 0; i < n; i++) {
          drum[i] = (data[i] + data[n + i]) / 2
          voice[i] = (data[6 * n + i] + data[7 * n + i]) / 2
        }
        return { start, summary: summarizeStems(drum, voice, input.samples) }
      }))
      for (const output of batch) {
        if (output.status === 'rejected') throw output.reason
        if (output.value) process.parentPort.postMessage(output.value)
      }
    }
  } finally { for (const handle of models.reverse()) handle.release() }
}

process.parentPort?.once('message', ({ data }) => {
  void infer(data).then(result => {
    if (data.task === 'beat') process.parentPort.postMessage(result ?? null)
  }).catch(() => process.exit(1))
})

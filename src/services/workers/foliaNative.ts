import { createRequire } from 'node:module'
import { availableParallelism, constants, freemem, getPriority, setPriority } from 'node:os'
import { mixBlock } from '../../core/stemMixer'
import { analyzeMix } from '../../core/mixAnalysis'
import { scanWindows } from '../analysis/foliaWindows'
import { beats } from '../analysis/mixModels'
import { verified } from '../analysis/mixCatalog'
import { mixSnapshot, nativeStemPlan, stemSamples, summarizeStems, windowSamples,
  type FoliaFeatures, type StemInput } from '../../core/foliaAnalysis'

type Tensor = { data: Float32Array; dims: number[] }
type Model = { clone(): Model; run(inputs: Tensor[], reuse?: Float32Array[]): Promise<Tensor[]>; release(): void }
type Load = (weights: Uint8Array, options: { threads: number; scratchDir: string }) => Model
type Input = { dir: string; temp: string } & (
  { task: 'beat'; pcm: Int16Array } | { task: 'stems'; frames: number } | { task: 'live' }
)
type LiveInput = { part: StemInput; index: number; count: number }

// 实时会话和完整扫描须向计算图输入完全相同的立体声样本。
function separator(model: Model) {
  const n = stemSamples, x = new Float32Array(2 * n)
  // 每路使用私有缓冲区，两个调用方均须在派发下一窗口前复制所需部分。
  const output = [new Float32Array(8 * n)]
  return async ({ pcm }: StemInput) => {
    if (pcm.length !== 2 * n) throw Error('Invalid window')
    for (let i = 0; i < n; i++) {
      x[i] = pcm[2 * i] / 32768
      x[n + i] = pcm[2 * i + 1] / 32768
    }
    const [{ data, dims }] = await model.run([{ data: x, dims: [1, 2, n] }], output)
    if (dims.join() !== [1, 4, 2, n].join() || data.length !== 8 * n) throw Error('Invalid shape')
    for (let i = 0; i < data.length; i++) if (!Number.isFinite(data[i])) throw Error('Invalid output')
    return data
  }
}

// 单路 CPU 失去调度即可阻塞整个同步推理。仅在限时推理期间稍提高实时辅助进程优先级，低配机器、自定义优先级、后台扫描和空闲期保持不变。
function boostLiveInference() {
  if (process.platform !== 'win32' || process.type !== 'utility' || availableParallelism() < 12) return
  const { PRIORITY_NORMAL, PRIORITY_ABOVE_NORMAL } = constants.priority
  try {
    if (getPriority() !== PRIORITY_NORMAL) return
    setPriority(0, PRIORITY_ABOVE_NORMAL)
    return () => {
      try { if (getPriority() === PRIORITY_ABOVE_NORMAL) setPriority(0, PRIORITY_NORMAL) }
      catch { /* 短时辅助进程中尽力执行。 */ }
    }
  } catch { /* 系统可能禁止调整优先级。 */ }
}

async function live(model: Model): Promise<never> {
  const separate = separator(model)
  const port = process.parentPort
  port.postMessage('ready')
  for (;;) {
    const { part, index, count } = await new Promise<LiveInput>(resolve =>
      port.once('message', event => resolve(event.data)))
    // 交付延迟也可能意味着队列即将耗尽。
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

async function infer(input: Input): Promise<FoliaFeatures | undefined> {
  const { dir, task, temp } = input
  const api = createRequire(import.meta.url)('./mnn/mnn.cjs') as { loadBeatThis: Load; loadHtdemucs: Load }
  const bytes = await verified(dir, task === 'beat' ? 5 : 4)
  const load = task === 'beat' ? api.loadBeatThis : api.loadHtdemucs
  // 争用时绑定固定性能核可能导致 MNN 同步线程池饥饿，交由系统调度并为小型设备预留余量。
  const { instances, threads } = nativeStemPlan(task === 'stems' ? input.frames : 0, availableParallelism(), freemem())
  const model = load(bytes, { threads, scratchDir: temp })
  // 张量已由库接管，首次推理分配激活缓冲区前释放 readFile 私有内存。
  const allocation = bytes.buffer
  if (allocation instanceof ArrayBuffer && bytes.byteLength === allocation.byteLength &&
      'transfer' in allocation && typeof allocation.transfer === 'function') allocation.transfer(0)
  const models = [model]
  try {
    if (task === 'live') return await live(model)
    if (task === 'beat') {
      const { pcm } = input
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
    // 只在首次运行前克隆，副本共享只读权重并独立保存激活值。全部副本用完后再释放原对象。
    while (models.length < instances && freemem() >= 4 * 1024 ** 3) {
      try { models.push(model.clone()) } catch { break }
    }
    const separate = models.map(separator), n = stemSamples
    const drum = new Float32Array(n), voice = new Float32Array(n)
    const port = process.parentPort
    const waiting = new Map<number, (part: StemInput) => void>()
    const accept = ({ data }: Electron.MessageEvent) => {
      const resolve = waiting.get(data.start)
      if (!resolve) return
      waiting.delete(data.start)
      resolve(data.part)
    }
    port.on('message', accept)
    try {
      await scanWindows(input.frames, models.length, async (lane, start) => {
        const part = await new Promise<StemInput>(resolve => {
          waiting.set(start, resolve)
          port.postMessage({ need: start })
        })
        if (part.samples !== Math.min(windowSamples, input.frames - start)) throw Error('Invalid window size')
        const data = await separate[lane](part)
        for (let i = 0; i < n; i++) {
          drum[i] = (data[i] + data[n + i]) / 2
          voice[i] = (data[6 * n + i] + data[7 * n + i]) / 2
        }
        return summarizeStems(drum, voice, part.samples)
      }, (start, summary) => port.postMessage({ start, summary }))
    } finally { port.off('message', accept) }
  } finally { for (const handle of models.reverse()) handle.release() }
}

process.parentPort?.once('message', ({ data }) => {
  void infer(data).then(result => {
    if (data.task === 'beat') process.parentPort.postMessage(result ?? null)
  }).catch(() => process.exit(1))
})

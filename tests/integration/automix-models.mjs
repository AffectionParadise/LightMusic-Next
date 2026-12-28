import { createRequire } from 'node:module'
import { Worker } from 'node:worker_threads'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

// 使用含四份已验证资源的独立目录，禁止使用真实播放器资料。
if (!process.argv[2]) throw Error('Pass an AutoMix model directory')
const rate = 44100
const pcm = new Int16Array(rate * 2 * 16)
for (let i = 0; i < pcm.length / 2; i++) {
  const t = i / rate
  pcm[i * 2] = pcm[i * 2 + 1] =
    4500 * Math.sin(2 * Math.PI * 440 * t) +
    16000 * Math.exp(-(t % 0.5) * 33) * Math.cos(2 * Math.PI * 110 * t)
}
const native = process.argv[3] != null
const workerData = {
  pcm,
  rate,
  channels: 2,
  threads: 2,
  models: [true, true, true],
  dir: resolve(process.argv[2])
}
const file = resolve('out/main/mixWorker.js')
// 在单次 Node 测试中验证共享工作线程入口。Electron 工具进程及 IPC 由重放测试覆盖。
const worker = new Worker(file, {
  workerData: native
    ? {
        ...workerData,
        device: Number(process.argv[3]),
        runtime: process.argv[5] || createRequire(import.meta.url).resolve('onnxruntime-node')
      }
    : workerData
})
const deadline = native ? setTimeout(() => void worker.terminate(), 160000) : undefined
const start = Date.now()
const stages = []
try {
  const result = await new Promise((resolve, reject) => {
    worker.on('message', (x) => {
      if (!x.progress) return resolve(x)
      stages.push(x.progress.models.length)
      console.log('progress', Date.now() - start, x.progress.models)
    })
    worker.once('error', reject)
    worker.once('exit', () => reject(Error('Early exit')))
  })
  assert.deepEqual(stages, [0, 1, 2, 3])
  assert.deepEqual(result.models, ['S-KEY', 'Beat This!', 'MDX-Net'])
  assert.ok(Math.abs(result.intro.bpm - 120) < 1)
  assert.ok(result.key >= 0 && result.key < 24)
  assert.ok(result.vocals.every((x) => Number.isFinite(x) && x >= 0 && x <= 1))
  assert.equal(
    result.beatProvider,
    native ? (process.argv[4] === 'cpu' ? 'CPU' : 'DirectML #' + process.argv[3]) : 'WASM'
  )
  console.log(
    'PASS AutoMix models',
    result.beatProvider,
    result.intro.bpm,
    result.key,
    Math.max(...result.vocals)
  )
} finally {
  clearTimeout(deadline)
  await worker.terminate()
}

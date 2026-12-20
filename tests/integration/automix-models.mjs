import { Worker } from 'node:worker_threads'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

// Supply an isolated directory with the four verified assets. Never use the real player profile.
if (!process.argv[2]) throw Error('Pass an AutoMix model directory')
const rate = 44100
const pcm = new Int16Array(rate * 2 * 16)
for (let i = 0; i < pcm.length / 2; i++) {
  const t = i / rate
  pcm[i * 2] = pcm[i * 2 + 1] =
    4500 * Math.sin(2 * Math.PI * 440 * t) +
    16000 * Math.exp(-(t % 0.5) * 33) * Math.cos(2 * Math.PI * 110 * t)
}
const worker = new Worker(resolve('out/main/mixWorker.js'), {
  workerData: {
    pcm,
    rate,
    channels: 2,
    threads: 2,
    models: [true, true, true],
    dir: resolve(process.argv[2])
  }
})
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
  console.log('PASS AutoMix models', result.intro.bpm, result.key, Math.max(...result.vocals))
} finally {
  await worker.terminate()
}

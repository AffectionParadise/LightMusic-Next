import assert from 'node:assert/strict'
import { existsSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { Worker } from 'node:worker_threads'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const corrupt = process.argv.includes('--corrupt-models')
const noHits = process.argv.includes('--no-drum-hits')
const native = process.argv.includes('--mnn')
const song = process.env.LIGHTMUSIC_TEST_SONG
const executablePath = process.env.LIGHTMUSIC_TEST_EXE
const seconds = process.argv.includes('--long') ? 165 : process.argv.includes('--mixer') ? 45 : 18
function sampleWav(file) {
  const rate = 44100
  const pcm = Buffer.alloc(rate * 2 * seconds)
  for (let i = 0; i < pcm.length / 2; i++) {
    const t = (i / rate) % 0.5
    const level = Math.floor(i / rate * 2) % 4 === 0 ? 1 : 0.6
    pcm.writeInt16LE(Math.round(level * Math.sin(t * 380) * Math.exp(-20 * t) * 24000), i * 2)
  }
  const header = Buffer.alloc(44)
  header.write('RIFF')
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  header.writeUInt32LE(36 + pcm.length, 4)
  writeFileSync(file, Buffer.concat([header, pcm]))
  writeFileSync(file.replace(/\.wav$/i, '.lrc'), '[00:00]夜色刚好\n[00:04]微光相随\n[00:08]晚风入梦')
}

const tempRoot = existsSync(tmpdir()) ? tmpdir() : resolve('.scratch')
process.env.TEMP = tempRoot
process.env.TMP = tempRoot
const fixture = mkdtempDisposableSync(join(tempRoot, 'lm-folia-ai-'))
const dir = fixture.path
const wav = song || join(dir, '夜色刚好.wav')
if (!song) sampleWav(wav)
const profile = join(dir, 'profile')
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile }
delete env.ELECTRON_RUN_AS_NODE
const models = process.env.LIGHTMUSIC_TEST_MIX_DIR
if (corrupt) assert.ok(!native && !song && process.argv.includes('--cpu'))
if (native || song || corrupt) assert.ok(models, 'Set LIGHTMUSIC_TEST_MIX_DIR')
if (models) {
  const { mkdirSync, copyFileSync } = await import('node:fs')
  mkdirSync(join(profile, 'AutoMix'), { recursive: true })
  const files = native ? ['beat_this-wgsl.bin', 'mel-filterbank.bin', 'htdemucs-wgsl.bin']
    : ['beat_this.onnx', 'mel-filterbank.bin', 'htdemucs-wgsl.bin', 'UVR-MDX-NET-Voc_FT.onnx']
  if (corrupt) files.push('beat_this-wgsl.bin')
  for (const file of files) {
    const dest = join(profile, 'AutoMix', file)
    if (corrupt && file.endsWith('-wgsl.bin')) {
      const { statSync, truncateSync } = await import('node:fs')
      writeFileSync(dest, '')
      truncateSync(dest, statSync(join(models, file)).size)
    } else copyFileSync(join(models, file), dest)
  }
}
const fallback = native || process.argv.includes('--cpu')
const load = []
async function startLoad() {
  if (!process.argv.includes('--load')) return
  const count = Math.min(12, Math.floor(availableParallelism() / 2))
  assert.ok(count > 0)
  await Promise.all(Array.from({ length: count }, () => new Promise((resolve, reject) => {
    const worker = new Worker(`
      const { parentPort } = require('node:worker_threads')
      const end = Date.now() + 315000
      let value = 0
      parentPort.postMessage('ready')
      while (Date.now() < end) for (let i = 0; i < 10000; i++) value += Math.sqrt(i + value % 11)
      parentPort.postMessage(value)
    `, { eval: true })
    load.push(worker)
    worker.once('message', resolve)
    worker.once('error', reject)
  })))
  console.log('Concurrent CPU workers', count)
}
const app = await electron.launch({ executablePath, args: [...(executablePath ? [] : [resolve('.')]), '--mute-audio', '--disable-audio-output', ...(fallback ? ['--disable-gpu', '--disable-features=WebGPU'] : [])], env })
try {
  if (executablePath) assert.ok(await app.evaluate(({ app }) => app.isPackaged))
  const w = await app.firstWindow()
  const controls = process.argv.includes('--live-controls')
  const whole = process.argv.includes('--whole-play')
  if (whole || controls) assert.ok(song && native && process.argv.includes('--mixer'))
  if (process.argv.includes('--continuity') || controls || whole) {
    // Observe the actual final Web Audio bus in the isolated player. Keep no audio.
    await w.addInitScript(() => {
      const connect = AudioNode.prototype.connect
      const create = AudioContext.prototype.createMediaElementSource
      window.mixInputs = []
      AudioContext.prototype.createMediaElementSource = function (el) {
        const source = create.call(this, el)
        const meter = this.createAnalyser()
        meter.fftSize = 8192
        connect.call(source, meter)
        window.mixInputs.push({ el, meter })
        return source
      }
      AudioNode.prototype.connect = function (to, ...args) {
        if (to === this.context.destination && this instanceof GainNode && !window.busMeter) {
          const meter = window.busMeter = this.context.createAnalyser()
          meter.fftSize = 8192
          connect.call(this, meter)
        }
        return connect.call(this, to, ...args)
      }
    })
    await w.reload()
  }
  const paths = [wav]
  if (controls) {
    const other = process.env.LIGHTMUSIC_TEST_SECOND
    assert.ok(other && other !== song && existsSync(other))
    paths.push(other)
  }
  await app.evaluate(({ dialog }, paths) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: paths })
  }, paths)
  await w.getByRole('button', { name: '添加歌曲文件', exact: true }).click()
  await w.locator(song ? '[data-track]' : '[data-track="夜色刚好"]').first().dblclick()
  const state = () => w.evaluate(() => window.light.initial())
  const patch = changes => w.evaluate(changes => window.light.send({ type: 'settings', patch: changes }), changes)
  if (song) {
    const local = Object.values((await state()).tracks).filter(t => !t.source)
    assert.equal(local.length, paths.length)
    if (whole && process.argv.includes('--load')) assert.ok(local[0].duration <= 280, 'Use a sample within the load-worker lifetime')
    if (controls) {
      const ids = local.sort((a, b) => a.duration - b.duration).map(t => t.id)
      await w.evaluate(ids => window.light.send({ type: 'play', ids, index: 0 }), ids)
      await w.waitForFunction(async id => {
        const s = await window.light.initial()
        return s.playing && s.queue.find(e => e.key === s.current)?.id === id
      }, ids[0])
    }
    console.log('Local sample', local[0].format, local[0].sampleRate, local[0].duration)
  }
  await startLoad()
  if (process.argv.includes('--mixer') || process.argv.includes('--ink')) {
    const { verify } = await import('./folia-inference.mjs')
    await verify(app, w, state, patch, fallback)
  } else {
  if (native) {
    await app.evaluate(({ utilityProcess, app }) => {
      const fork = utilityProcess.fork
      const progress = globalThis.nativeProgress = []
      const feed = globalThis.stemFeed = { frames: 0, bytes: 0, sent: 0, outstanding: 0, invalid: 0 }
      utilityProcess.fork = function (...args) {
        const child = fork.apply(this, args)
        if (args[2]?.serviceName === 'LightMusic MNN') {
          const start = Date.now()
          const send = child.postMessage
          child.postMessage = function (message, ...rest) {
            if (message.task === 'stems') {
              feed.frames = message.frames
              if ('pcm' in message) feed.invalid++
            } else if (message.part) {
              if (message.start !== feed.sent * 132300) feed.invalid++
              feed.bytes = Math.max(feed.bytes, message.part.pcm.buffer.byteLength)
              feed.outstanding = Math.max(feed.outstanding, ++feed.sent - progress.length)
            }
            return send.call(this, message, ...rest)
          }
          child.on('message', message => {
            if (!message?.summary) return
            const memory = app.getAppMetrics().find(p => p.pid === child.pid)?.memory
            progress.push({ start: message.start, ms: Date.now() - start,
              kib: memory?.peakWorkingSetSize || memory?.workingSetSize || 0 })
          })
        }
        return child
      }
    })
    const inventory = (await state()).mixFiles
    assert.ok(inventory[5] > 0 && inventory[3] > 0 && inventory[4] > 0)
    assert.ok(!inventory[0] && !inventory[2], 'Native-only profile must have no ONNX fallbacks')
    await w.evaluate(() => window.light.send({ type: 'mixFile', action: 'get', model: 5 }))
    await w.waitForFunction(async () => (await window.light.initial()).mixInstall?.state === 'done')
  }
  assert.equal((await state()).prefs.foliaAnalysis, false)
  await patch({ foliaAnalysis: true, mixSuspend: true })
  assert.equal((await state()).foliaScan?.status, 'waiting')
  await patch({ mixSuspend: false })
  if (models) {
    assert.equal((await state()).foliaScan?.status, 'analyzing')
    await patch({ foliaAnalysis: false })
    assert.equal((await state()).foliaScan, undefined)
    await patch({ foliaAnalysis: true })
    await w.evaluate(() => window.light.send({ type: 'toggle' }))
    const start = Date.now()
    let scan
    let prev
    while (Date.now() - start < 305000) {
      scan = (await state()).foliaScan
      if (!scan || scan.status !== 'analyzing') break
      const phase = scan.job ? 'WebGPU' : 'background'
      if (phase !== prev) console.log('phase', phase)
      prev = phase
      await new Promise(resolve => setTimeout(resolve, 500))
    }
    console.log('analysis', JSON.stringify({
      status: scan?.status, beats: scan?.data?.beatTimes.length, bars: scan?.data?.downbeats?.length,
      coverage: scan?.data?.coverage, vocalFrames: scan?.data?.vocals?.levels.length, drumHits: scan?.data?.drums?.length,
      backend: scan?.data?.provider, stems: scan?.device, elapsed: Date.now() - start
    }))
    if (native) {
      const progress = await app.evaluate(() => globalThis.nativeProgress)
      console.log('MNN windows', progress.length, 'first/last ms', progress[0]?.ms, progress.at(-1)?.ms)
      const peak = Math.max(0, ...progress.map(m => m.kib)) / 1024
      console.log('MNN stem process peak MiB', peak.toFixed(1))
      if (process.platform === 'win32' && progress.length) assert.ok(peak > 0)
      assert.ok(progress.every((m, i) => m.start === i * 132300))
      if (scan?.data?.vocals) {
        const feed = await app.evaluate(() => globalThis.stemFeed)
        console.log('Native PCM feed', JSON.stringify(feed))
        assert.equal(feed.invalid, 0)
        assert.equal(feed.bytes, 172032 * 4)
        assert.ok(feed.outstanding >= 1 && feed.outstanding <= 8)
        assert.equal(feed.sent, Math.ceil(feed.frames / 132300))
        assert.equal(progress.length, feed.sent)
        assert.equal(progress.length, Math.ceil(scan.data.vocals.levels.length / 30))
      }
    }
    assert.ok(['partial', 'ready'].includes(scan?.status))
    if (native) {
      assert.equal(scan.device, 'mnn')
      assert.equal(scan.data.provider, 'MNN')
      assert.equal(scan.status, 'ready')
    }
    if (song) {
      const duration = Object.values((await state()).tracks)[0].duration
      const { beatTimes, drums, vocals: { levels } } = scan.data
      assert.ok(beatTimes.length > 10 && beatTimes.every((t, i) => t >= 0 && t < duration && (!i || t > beatTimes[i - 1])))
      if (noHits) assert.deepEqual(drums, [])
      else assert.ok(drums.length > 0)
      assert.ok(drums.every(d => d.time >= 0 && d.time < duration && Number.isFinite(d.strength)))
      assert.ok(Math.abs(levels.length - duration * 10) <= 2)
      assert.ok(levels.every(n => n >= 0 && n <= 1) && Math.max(...levels) > 0.01)
      console.log('Drum classes', [...new Set(drums.map(d => d.kind))], 'vocal range', Math.min(...levels), Math.max(...levels))
    } else {
    const unexpected = scan.data.beatTimes.filter((time, i, times) =>
      time >= seconds || Math.abs(time - Math.round(time * 2) / 2) > 0.1 || time - times[i - 1] < 0.4)
    console.log('Pulse alignment', { first: scan.data.beatTimes.slice(0, 3), last: scan.data.beatTimes.slice(-3), unexpected: unexpected.slice(0, 4) })
    assert.ok(scan.data.beatTimes.length > 10)
    assert.deepEqual(unexpected, [])
    assert.equal(scan.data.beatTimes.length, seconds * 2)
    assert.ok(scan.data.downbeats.length > 0 && scan.data.downbeats.length < scan.data.beatTimes.length / 2)
    const aligned = scan.data.downbeats.filter(t => Math.abs(t - Math.round(t / 2) * 2) < 0.1)
    assert.ok(aligned.length >= scan.data.downbeats.length * 0.8, 'Expected downbeats on the louder pulses')
    assert.ok(scan.data.vocals.levels.length >= seconds * 10 - 1)
    assert.ok(scan.data.beatTimes.some(t => Math.abs(t - seconds / 2) < 1), 'Missing center beats')
    assert.ok(scan.data.beatTimes.at(-1) > seconds - 2, 'Missing final beats')
    if (native) assert.equal(scan.data.drums.length, seconds * 2)
    if (scan.device === 'webgpu') assert.ok(scan.data.drums.length > 10)
    if (fallback && !native) {
      if (!corrupt && (await state()).mixFiles.length > 5) {
        assert.equal(scan.device, 'mnn')
        assert.ok(scan.data.drums.length > 10)
      } else {
        assert.equal(scan.device, 'fallback')
        assert.equal(scan.data.drums, undefined)
        assert.notEqual(scan.data.provider, 'MNN')
      }
    }
    }
    assert.equal(await w.evaluate(() => window.light.foliaWindow('x'.repeat(36), 0)), undefined)
  } else assert.equal((await state()).foliaScan?.status, 'missing')
  await patch({ foliaAnalysis: false })
  assert.equal((await state()).foliaScan, undefined)
  console.log('PASS Folia analysis lifecycle', models ? 'with installed models' : 'without weights')
  }
} finally {
  await Promise.all(load.map(worker => worker.terminate()))
  await app.close()
  fixture.remove()
}

// Run with node tests/e2e/effect-matrix.mjs browser|shared|exclusive wav|pcm|hls
// Add --quick for routing and overload cases or --sweep for live control
// transitions on WAV. --scene-sweep cycles all recommended scenes on WAV.
// --formats tests WASAPI rate/depth changes. --restart recreates the DSP
// clock at each rate. --device=N selects a Windows endpoint (1-based).
// Every run uses its own disposable application profile.
// A live, muted sweep. Native captures are silenced before the real sink.
// The exclusive run briefly owns the configured default playback device.
import { _electron as electron } from 'playwright'
import { reserveAudioOutput } from '../helpers/audio-output.mjs'
import { measurePeaks } from '../audio/viper-reference/true-peak.mjs'
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { verifyFormats } from './output-formats.mjs'
import { eqPresets } from '../../src/shared/eqPresets.ts'
import { scenes, devices } from '../../src/shared/listening.ts'
const output = process.argv[2] || 'browser',
  format = process.argv[3] || 'wav'
assert.ok(['browser', 'shared', 'exclusive'].includes(output) && ['wav', 'pcm', 'hls'].includes(format))
const formats = process.argv.includes('--formats')
const restart = process.argv.includes('--restart')
const deviceIndex = Number(process.argv.find((s) => s.startsWith('--device='))?.slice(9) ?? 0)
assert.ok(Number.isInteger(deviceIndex) && deviceIndex >= 0 && (!deviceIndex || output !== 'browser'))
if (restart) assert.ok(formats)
if (formats) assert.ok(output !== 'browser' && format === 'wav')
const sceneSweep = process.argv.includes('--scene-sweep')
const sweep = sceneSweep || process.argv.includes('--sweep')
if (sweep) assert.equal(format, 'wav', 'The step bound requires a lossless tone')
const bassAudit = process.argv.includes('--viper-bass')
const gainAudit = process.argv.includes('--viper-gain')
const interrupt = process.argv.includes('--viper-interrupt')
// --pcm-live keeps the genuine media URL. It requires a Chromium build
// without native AIFF support, so it cannot pass on a different decoder.
const natural = process.argv.includes('--pcm-live')
const startAudit = natural || process.argv.includes('--pcm-start') || process.argv.includes('--pcm-cold')
const rejectFirstRead = process.argv.includes('--pcm-start')
if (startAudit) assert.equal(format, 'pcm')
const levelAudit = process.argv.includes('--viper-level')
const spaceAudit = levelAudit || process.argv.includes('--viper-space')
const focus = spaceAudit || process.argv.includes('--viper-focus')
const rack = process.argv.includes('--viper') || bassAudit || gainAudit || focus
const calibration = process.argv.includes('--ddc')
assert.ok(!rack || (!calibration && !quickMode()), 'Use --viper alone')
function quickMode() {
  return sweep || process.argv.includes('--quick')
}
const quick = calibration || quickMode()
const scratch = resolve('.scratch/runs/effect-matrix')
mkdirSync(scratch, { recursive: true })
const profile = mkdtempDisposableSync(join(scratch, 'profile-'))
const dir = profile.path
const id = 'd'.repeat(64),
  rate = 48000,
  duration = quick ? 30 : 120
const tones = [60, 120, 250, 500, 1000, 2000, 3000, 4000, 8000, 12000, 16000, 5200, 4300, 2330]
function fixture() {
  // One cycle is repeated exactly. Stereo side energy is distinct from center content.
  const block = Buffer.alloc(4800 * 4)
  for (let i = 0; i < 4800; i++)
    for (let ch = 0; ch < 2; ch++) {
      const s = tones.reduce(
        (s, f, k) =>
          s +
          (k === 0 || k === 4 ? 0.095 : f === 5200 ? 0.085 : 0.034) *
            Math.sin(
              (2 * Math.PI * i * f) / rate + 0.51 * k * k + (ch && (k % 3 === 1 || f === 4300) ? 1.48 : 0)
            ),
        0
      )
      block.writeInt16LE(
        Math.round(32767 * (sweep ? 0.13 * Math.sin((2 * Math.PI * 90 * i) / rate + ch * 1.23) : s)),
        4 * i + ch * 2
      )
    }
  const file = Buffer.alloc(44 + duration * rate * 4)
  file.write('RIFF')
  file.writeUInt32LE(file.length - 8, 4)
  file.write('WAVEfmt ', 8)
  file.writeUInt32LE(16, 16)
  file.writeUInt16LE(1, 20)
  file.writeUInt16LE(2, 22)
  file.writeUInt32LE(rate, 24)
  file.writeUInt32LE(rate * 4, 28)
  file.writeUInt16LE(4, 32)
  file.writeUInt16LE(16, 34)
  file.write('data', 36)
  file.writeUInt32LE(file.length - 44, 40)
  file.fill(block, 44)
  if (spaceAudit) {
    // 12 kHz, phased halfway between samples. Identical PCM before
    // decoding on all three routes, opposite polarity on the right.
    const probe = Buffer.alloc(16)
    for (let i = 0; i < 4; i++) {
      probe.writeInt16LE(i < 2 ? 14745 : -14745, 4 * i)
      probe.writeInt16LE(i < 2 ? -8847 : 8847, 4 * i + 2)
    }
    file.fill(probe, 44 + 80 * rate * 4, 44 + 100 * rate * 4)
  }
  // Last eight seconds are percussive. Punch should react to attacks,
  // without imposing a static EQ change on the sustained test signal.
  const bursts = Buffer.from(block)
  for (let i = 0; i < 4800; i++) {
    const gain = 0.08 + 1.35 * Math.exp(-i / 530)
    for (const p of [4 * i, 4 * i + 2]) bursts.writeInt16LE(Math.round(block.readInt16LE(p) * gain), p)
  }
  if (!sweep) file.fill(bursts, 44 + (duration - 8) * rate * 4)
  writeFileSync(join(dir, 'tone.wav'), file)
  if (format === 'wav') return 'tone.wav'
  const gst = resolve('resources/gstreamer'),
    bin = join(gst, 'bin')
  const convert = (extra) =>
    execFileSync(
      join(bin, 'gst-launch-1.0.exe'),
      [
        '-q',
        'filesrc',
        'location=tone.wav',
        '!',
        'wavparse',
        '!',
        'audioconvert',
        '!',
        ...extra.split(' ')
      ],
      {
        windowsHide: true,
        cwd: dir,
        timeout: 35000,
        env: {
          ...process.env,
          PATH: bin + ';' + process.env.PATH,
          GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
          GST_PLUGIN_PATH: '',
          GST_REGISTRY_FORK: 'no',
          GST_REGISTRY: join(dir, 'gen.bin')
        }
      }
    )
  if (format === 'pcm') {
    convert('aiffmux ! filesink location=tone.aiff')
    return 'tone.aiff'
  }
  convert(
    'avenc_aac bitrate=256000 ! aacparse ! mp4mux fragment-duration=1000 ! filesink location=tone.mp4'
  )
  const data = readFileSync(join(dir, 'tone.mp4')),
    cuts = []
  for (let i = 0; i + 8 <= data.length;) {
    const size = data.readUInt32BE(i)
    assert.ok(size >= 8)
    if (data.toString('ascii', i + 4, i + 8) === 'moof') cuts.push(i)
    i += size
  }
  assert.ok(cuts.length >= 10)
  writeFileSync(join(dir, 'init.mp4'), data.subarray(0, cuts[0]))
  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:7',
    '#EXT-X-TARGETDURATION:2',
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-MAP:URI="init.mp4"'
  ]
  const part = (46 * 1024) / rate
  for (const [i, start] of cuts.entries()) {
    const name = i + '.m4s'
    writeFileSync(join(dir, name), data.subarray(start, cuts[i + 1]))
    lines.push('#EXTINF:' + (i === cuts.length - 1 ? duration + 1024 / rate - part * i : part) + ',', name)
  }
  writeFileSync(join(dir, 'tone.m3u8'), [...lines, '#EXT-X-ENDLIST', ''].join('\n'))
  return 'tone.m3u8'
}
const filename = fixture()
const track = {
  id,
  filename,
  path: join(dir, filename),
  format: filename.split('.')[1].toUpperCase(),
  video: false,
  title: 'PCM audit',
  artist: 'Synthetic',
  duration: format === 'hls' ? 0 : duration,
  replayGain: levelAudit ? 6 : -6,
  playbackNotes: levelAudit ? {
    // Simulate stale gain metadata for a recording replaced on disk.
    marks: [],
    measurement: { lufs: -22, peak: -9, wave: [0.3] },
    albumAnalysis: { lufs: -22, peak: -9, count: 1, group: 'peak test' }
  } : undefined,
  albumGain: -3,
  qualityChecked: true
}
writeFileSync(
  join(dir, 'library.json'),
  JSON.stringify({
    version: 1,
    data: { [id]: track },
    lists: [{ id: 'local', kind: 'local', title: 'Local', ids: [id] }],
    queue: [{ id, key: 'test' }],
    current: 'test',
    prefs: {
      output,
      autoResume: false,
      volume: 1,
      videoVolume: 1,
      autoCheckUpdates: false,
      reduce: true,
      onlineLyrics: false,
      skipFailed: false,
      transcodeFallback: true,
      autoSwitch: false,
      transition: 'normal',
      suggest: false,
      hotSearch: false
    }
  })
)
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: dir,
  LIGHTMUSIC_TEST_WINDOWS: 'hidden',
  LIGHTMUSIC_TEST_OUTPUT: '1'
}
delete env.ELECTRON_RUN_AS_NODE
const releaseOutput = await reserveAudioOutput()
const results = [],
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
// Inspect every consecutive sample during both leisurely edits and rapid
// reversals. A 90 Hz sine is smooth enough to expose control discontinuities.
// Capture interleaved samples from the same render block. Independent
// analyser reads can straddle a quantum and distort the measured side level.
async function tapStereo(w, sweep) {
  await w.evaluate((sweep) => {
    const tap = new AudioWorkletNode(window.end.context, 'light-tap')
    window.end.connect(tap)
    tap.connect(window.end.context.destination)
    window.testTap = tap
    const blocks = (window.sweep = [])
    tap.port.onmessage = ({ data: { bytes } }) => {
      blocks.push(new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4))
      if (!sweep && blocks.length > 14) blocks.shift()
    }
    tap.port.postMessage(1)
  }, sweep)
}

async function checkAutomation(w, send, native) {
  if (native)
    await app.evaluate(() => {
      globalThis.sweep = []
    })
  else await tapStereo(w, true)
  const settings = sceneSweep ? scenes.map((item) => item.patch) : [
    {
      viperEnabled: true,
      viperEq: true,
      viperBands: [4, 3, 2, 1, 0, -2, 0, 3, 2, 1],
      viperLatency: true,
      viperRoom: 'studio',
      viperVerb: true,
      viperArea: 1,
      viperSurround: 70,
      viperDelay: 3,
      viperFet: true,
      viperKneeGain: 50,
      viperAutoGain: true,
      viperAgc: 80,
      viperBalance: -35,
      stereo: 100,
      pan: 0.82,
      fir: true,
      taps: [1, 0.6],
      mono: false,
      karaoke: 65,
      echo: 0.32,
      echoDelay: 260,
      reverb: 26,
      room: 90,
      compress: true,
      threshold: -24,
      ratio: 4
    },
    {
      viperEnabled: true,
      viperEq: true,
      viperBands: [-4, -3, -2, -1, 0, 1, 2, 3, 2, 0],
      viperLatency: false,
      viperRoom: 'off',
      viperVerb: true,
      viperArea: 10,
      viperSurround: 90,
      viperDelay: 29,
      viperFet: true,
      viperKneeGain: 90,
      viperAutoGain: true,
      viperAgc: 0,
      viperBalance: 65,
      stereo: 0,
      pan: -0.82,
      fir: false,
      mono: true,
      karaoke: 0,
      echo: 0.4,
      echoDelay: 220,
      reverb: 32,
      room: 20,
      compress: false
    },
    {
      viperEnabled: false,
      stereo: 0,
      pan: 0,
      fir: true,
      taps: [0.3, 0.5],
      mono: false,
      karaoke: 0,
      echo: 0,
      reverb: 0,
      compress: false
    }
  ]

  await w.waitForTimeout(340)
  for (let i = 0; i < 60; i++) {
    await send({ type: 'settings', patch: settings[i % settings.length] })
    await w.waitForTimeout(i < 12 ? 120 : 16)
  }
  await w.waitForTimeout(350)
  const summarize = () => {
    const last = [0, 0]
    let count = 0,
      zeroRun = 0,
      longestZeroRun = 0,
      peak = 0,
      step = 0,
      active = 0
    for (const block of globalThis.sweep)
      for (const v of block) {
        zeroRun = v === 0 ? zeroRun + 1 : 0
        longestZeroRun = Math.max(longestZeroRun, zeroRun)
        const ch = count % 2
        if (count >= 2) step = Math.max(step, Math.abs(v - last[ch]))
        last[ch] = v
        peak = Math.max(peak, Math.abs(v))
        if (Math.abs(v) > 0.03) active++
        count++
      }
    return { count, peak, step, active, longestZeroRun }
  }
  const values = native ? await app.evaluate(summarize) : await w.evaluate(summarize)
  console.log('SWEEP', output, values)
  results.push(values)
  // A full render block of digital silence is never part of this stereo tone.
  assert.ok(values.longestZeroRun < 2 * 128, 'effect switch muted a render block')
  assert.ok(values.active > 50000 && values.count > 48000 * 4 && values.peak < 1 && values.step < 0.022)
}

async function measure() {
  const w = await app.firstWindow()
  w.setDefaultTimeout(16000)
  const native = output !== 'browser'
  // The injected probe only reads the end of the graph. No DSP is simulated.
  if (native)
    await app.evaluate(({ ipcMain }) => {
      globalThis.samples = []
      ipcMain.prependListener('pcm', (_e, token, rate, bytes) => {
        globalThis.samples.push(
          new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4).slice()
        )
        bytes.fill(0)
        globalThis.sweep?.push(globalThis.samples.at(-1))
        globalThis.rate = rate
        if (globalThis.samples.length > 32) globalThis.samples.shift()
      })
    })
  await w.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode && this instanceof GainNode && !window.end)
        window.end = this
      return connect.call(this, to, ...rest)
    }
    const media = AudioContext.prototype.createMediaElementSource
    AudioContext.prototype.createMediaElementSource = function (el) {
      ;(window.players ??= []).push(el)
      return media.call(this, el)
    }
  })
  if (format === 'pcm')
    await w.addInitScript(({ rejectFirst, natural }) => {
      const observed = new WeakSet()
      const events = window.pcmEvents = []
      let count = 0
      const record = name => events.push({ name, ms: Math.round(performance.now()) })
      // Some Chromium builds decode AIFF. Fail only the first media URL to
      // exercise the application's real GStreamer conversion and PCM replay.
      const proto = HTMLMediaElement.prototype
      const src = Object.getOwnPropertyDescriptor(proto, 'src')
      Object.defineProperty(proto, 'src', {
        ...src,
        set(value) {
          if (String(value).startsWith('light://pcm/')) {
            record('pcm')
            if (rejectFirst && ++count === 1) {
              record('rejected')
              src.set.call(this, 'data:audio/wav,invalid')
              return
            }
            for (const name of ['loadedmetadata','playing'])
              this.addEventListener(name, () => record(name), { once: true })
          }
          if (String(value).startsWith('light://media/')) {
            record('source')
            if (natural) {
              if (!observed.has(this)) {
                observed.add(this)
                this.addEventListener('error', (e) => {
                  if (e.isTrusted && this.error) record('native-error')
                }, { once: true })
              }
              return src.set.call(this, value)
            }
            // Exercise the native-output startup race deterministically. A
            // second decoder error must not abort the pending PCM conversion.
            this.addEventListener(
              'error',
              () =>
                queueMicrotask(() => {
                  if (this.error) this.dispatchEvent(new Event('error'))
                }),
              { once: true }
            )
            src.set.call(this, 'data:audio/wav,invalid')
          } else src.set.call(this, value)
        }
      })
    }, { rejectFirst: rejectFirstRead, natural })
  await w.reload()
  await w.locator('main').waitFor()
  const read = () => w.evaluate(() => window.light.initial())
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  if (deviceIndex) {
    const endpoints = await w.evaluate(() => window.light.endpoints())
    assert.ok(endpoints[deviceIndex - 1], 'Unknown endpoint index')
    await send({ type: 'settings', patch: { nativeDevice: endpoints[deviceIndex - 1].id } })
  }
  await send({ type: 'play', ids: [id] })
  for (let i = 0; i < 240; i++) {
    const state = await read()
    if (
      state.error ||
      state.outputFallback ||
      ((!native || state.outputInfo) &&
        (await w.evaluate(() => window.players?.some((el) => el.currentTime > 0.45 && !el.paused))))
    )
      break
    await w.waitForTimeout(60)
  }
  const initial = await read()
  if (startAudit) console.log('PCM events', await w.evaluate(() => window.pcmEvents))
  assert.ok(
    initial.playing && !initial.error && !initial.outputFallback && initial.prefs.output === output,
    JSON.stringify([initial.error, initial.outputInfo, initial.outputFallback])
  )
  if (native) assert.match(initial.outputInfo, /WASAPI/)
  const src = await w.evaluate(() =>
    window.players
      .find((el) => !el.paused)
      ?.currentSrc.split('/')
      .slice(0, 3)
      .join('/')
  )
  if (format === 'pcm') assert.equal(src, 'light://pcm')
  else if (format === 'wav') assert.equal(src, 'light://media')
  else assert.ok(src.startsWith('blob:') || src.startsWith('light://hls'), src)
  console.log('ROUTE', format, output, initial.outputInfo || 'Web Audio', src)
  if (formats)
    return verifyFormats({ app, w, send, read, initial, id, results, output, deviceIndex, restart })
  // A frozen analyser or the last buffered WASAPI packets can still look
  // healthy. Require a live clock on the same session and device as well.
  let lastTime = initial.time
  const checkPlayback = (state, name) => {
    assert.ok(
      state.session === initial.session && state.playing && state.time > lastTime &&
        !state.outputFallback && !state.error && state.prefs.output === output &&
        (!native || state.outputInfo === initial.outputInfo),
      JSON.stringify({ name, lastTime, time: state.time, error: state.error, output: state.outputInfo })
    )
    lastTime = state.time
  }
  if (sweep) {
    await checkAutomation(w, send, native)
    checkPlayback(await read(), 'live switching')
    return
  }
  if (!native) await tapStereo(w, false)
  const capture = async () => {
    let samples
    if (native)
      samples = await app.evaluate(() => [
        globalThis.rate,
        Array.from(Float32Array.from(globalThis.samples.splice(0).slice(-14).flatMap((a) => Array.from(a))))
      ])
    else
      samples = await w.evaluate(() => [
        window.end.context.sampleRate,
        window.sweep.splice(0).flatMap((block) => Array.from(block))
      ])
    // Consume the capture window. A stalled tap must fail the next check.
    const [hz, raw] = samples,
      n = Math.round(hz / 10)
    assert.ok(raw.length >= 2 * n)
    const x = raw.slice(-2 * n)
    let reconstructed
    if (spaceAudit) {
      const channels = [0, 1].map((ch) => Float32Array.from({ length: n }, (_, i) => x[2 * i + ch]))
      reconstructed = measurePeaks(channels)
    }
    let peak = 0,
      energy = 0,
      side = 0
    for (let i = 0; i < x.length; i += 2) {
      peak = Math.max(peak, Math.abs(x[i]), Math.abs(x[i + 1]))
      energy += x[i] ** 2 + x[i + 1] ** 2
      side += (x[i] - x[i + 1]) ** 2
    }
    const bands = [0, 1].flatMap((ch) =>
      [...tones, 10400].map((f) => {
        const co = Math.cos((2 * Math.PI * f) / hz),
          si = Math.sin((2 * Math.PI * f) / hz)
        let a = 0,
          b = 0
        for (let i = ch; i < x.length; i += 2) {
          const t = a * co - b * si + x[i]
          b = b * co + a * si
          a = t
        }
        return (Math.hypot(a, b) * 2) / n
      })
    )
    // The exciter generates the second harmonic of the isolated 5.2 kHz tone.
    const harmonic = Math.max(bands[tones.length], bands.at(-1))
    bands.pop()
    bands.splice(tones.length, 1)
    return { hz, peak, reconstructed, harmonic, rms: Math.sqrt(energy / (2 * n)), side: Math.sqrt(side / n), bands }
  }

  if (startAudit) {
    const events = await w.evaluate(() => window.pcmEvents)
    const names = events.map((e) => e.name)
    assert.equal(names.filter((n) => n === 'pcm').length, rejectFirstRead ? 2 : 1)
    if (natural) assert.ok(names.includes('native-error') && names.indexOf('native-error') < names.indexOf('pcm'))
    assert.ok(names.includes('loadedmetadata') && names.includes('playing'))
    // The browser tap was just attached. Wait for a complete first window.
    await w.waitForTimeout(350)
    await capture()
    await w.waitForTimeout(450)
    const samples = await capture()
    const state = await read()
    assert.ok(samples.rms > 0.02 && samples.peak < 1 && state.time > initial.time)
    assert.ok(state.playing && !state.error && !state.outputFallback)
    assert.equal(state.session, initial.session)
    assert.equal(state.outputInfo, initial.outputInfo)
    results.push({ ok: true, events, rms:samples.rms, peak:samples.peak, route:state.outputInfo || 'Web Audio' })
    return
  }
  if (levelAudit) {
    const { checkLevel } = await import('./viper-level.mjs')
    return checkLevel({ w, read, send, capture, initial, results })
  }
  const cases = []
  const add = (name, patch, wait = 250) => cases.push({ name, patch, wait })
  const hot = {
    eq: Array(10).fill(10),
    stereo: 75,
    fir: true,
    taps: [1.8, 1.5, 1.2],
    reverb: 30,
    subBass: 85,
    punch: 80
  }
  if (!quick) {
    for (const e of eqPresets.slice(1)) add('eq/' + e.id, { eq: e.gains })
  }
  add('parametric', { parametric: true, centers: [60, 250, 1000, 4000, 12000], peaks: [-4, 5, 3, -6, 3] })
  add('pitch', { pitch: 5 }, 470)
  const speed = initial.tracks[id].video ? 'videoSpeed' : 'speed'
  add('tape', { tape: true, [speed]: 1.25 }, 580)
  add('flat EQ', { eq: eqPresets[0].gains }, 550)
  add('pan', { pan: -0.75 }, 390)
  add('mono', { mono: true })
  add('width', { stereo: 85 })
  add('center cancellation', { karaoke: 70 })
  add('high-pass', { high: 800 })
  add('low-pass', { low: 1400 })
  add('FIR', { fir: true, taps: [0.5, 0.5] })
  add('compress', { compress: true, threshold: -30, ratio: 6 }, 480)
  if (!quick) {
    add('track gain', { replay: true, albumGain: false }, 850)
    add('album gain', { replay: true, albumGain: true })
    if ('smartGain' in initial.prefs) add('smart gain', { replay: true, smartGain: true })
    for (const key of ['fidelity', 'subBass', 'surround']) add('control/' + key, { [key]: 100 }, 420)
    for (const e of scenes.slice(1)) add('scene/' + e.id, e.patch, e.id === 'hall' ? 520 : 360)
    for (const e of devices.slice(1)) add('device/' + e.id, { deviceVoice: e.id })
    for (const side of [0, 1])
      add(side ? 'right ear' : 'left ear', {
        earEnabled: true,
        earCurve: Array.from({ length: 12 }, (_, i) => (Math.floor(i / 6) === side ? 3 : 0))
      })
    if ('viperEnabled' in initial.prefs) {
      const v = await import('../../src/shared/viper.ts')
      const color = (name, patch, wait = 370) =>
        add(
          'viper/' + name,
          { viperEnabled: true, viperTrim: 0, viperBass: 0, viperClarity: 0, ...patch },
          wait
        )
      for (const cfg of v.viperProfiles) add('profile/' + cfg.en, cfg.values, 400)
      for (const mode of v.viperModes?.viperBassMode ?? v.bassModes)
        color('bass-' + mode, { viperBassMode: mode, viperBass: 7 })
      for (const mode of v.viperModes?.viperClarityMode ?? v.clarityModes)
        color('clarity-' + mode, { viperClarityMode: mode, viperClarity: 6 })
      color('tube', { viperTube: 95 })
      color('crossfeed', { viperCrossfeed: 90 })
      color('space', { viperSurround: 85, viperDelay: 7 })
      color('trim', { viperTrim: -7 })
      if ('viperAnalog' in initial.prefs) {
        for (const k of ['viperAnalog', 'viperExciter', 'viperField', 'viperMonoBass'])
          color(k, { [k]: 95 })
        color('auto gain', { viperAgc: 100, viperTarget: -12 })
        color('peak ceiling', { viperCeiling: -12 })
        if ('viperImpulse' in initial.prefs) {
          // A two-tap, stereo WAV stored in this run's isolated IR library.
          const impulse = readFileSync(join(dir, 'tone.wav')).subarray(0, 44 + 4096)
          impulse.writeUInt32LE(impulse.length - 8, 4)
          impulse.writeUInt32LE(impulse.length - 44, 40)
          impulse.fill(0, 44)
          for (const ch of [0, 2]) {
            impulse.writeInt16LE(26000, 44 + ch)
            impulse.writeInt16LE(15000, 44 + 4 * 13 + ch)
          }
          const id = await w.evaluate(async (raw) => {
            const bytes = Uint8Array.from(raw).buffer
            const id = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
              b.toString(16).padStart(2, '0')
            ).join('')
            const db = await new Promise((resolve, reject) => {
              const open = indexedDB.open('lightmusic-impulses', 1)
              open.onupgradeneeded = () => {
                open.result.createObjectStore('list', { keyPath: 'id' })
                open.result.createObjectStore('samples')
              }
              open.onsuccess = () => resolve(open.result)
              open.onerror = () => reject(open.error)
            })
            await new Promise((resolve, reject) => {
              const tx = db.transaction('samples', 'readwrite')
              tx.objectStore('samples').put(bytes, id)
              tx.oncomplete = resolve
              tx.onabort = () => reject(tx.error)
            })
            db.close()
            return id
          }, Array.from(impulse))
          color('convolver', { viperImpulse: id, viperWet: 100 })
          color('convolver half', { viperImpulse: id, viperWet: 50 })
          if ('viperIrCross' in initial.prefs) {
            color('IR half', { viperImpulse: id, viperWet: 100, viperIrCross: 50 })
            color('IR high', { viperImpulse: id, viperWet: 100, viperIrCross: 80 })
          }
        }
        color('center', { viperCenter: -5 })
        color('FET', { viperFet: true, viperThreshold: -34 })
        for (const viperRoom of v.viperModes.viperRoom.slice(1)) color(viperRoom, { viperRoom })
        for (const viperMonitor of v.viperModes.viperMonitor)
          color(viperMonitor, { viperMonitor, viperDynamic: 90 })
        if (v.fireCurves) {
          for (const curve of v.fireCurves)
            color('EQ ' + curve.en, { viperEq: true, viperBands: curve.values })
          color('EQ custom', { viperEq: true, viperBands: [0, 0, -3, 0, 0, 5, 0, 0, 0, -2] })
          for (const viperCrossfeed of [30, 60, 100]) color('Cure ' + viperCrossfeed, { viperCrossfeed })
          color('left balance', { viperBalance: -75 })
          color('right balance', { viperBalance: 75 })
          color('output boost', { viperTrim: 3 })
          color('small speaker', { viperSpeaker: true, viperSpeakerLow: 180, viperSpeakerHigh: 5000 })
          color('speaker priority', { viperSpeaker: true, viperRoom: 'cinema', viperCrossfeed: 100 })
          for (const [n, viperArea, viperRoomWidth, viperDamping] of [
            ['booth', 0, 0, 20],
            ['lounge', 5, 5, 48],
            ['auditorium', 10, 10, 80]
          ])
            color(n, {
              viperVerb: true,
              viperDry: 70,
              viperReverbWet: 60,
              viperArea,
              viperRoomWidth,
              viperDamping
            })
          // Let the master limiter release after the +3 dB direct path and reverb tail.
          color('room dry', { viperVerb: true, viperDry: 50, viperReverbWet: 0 }, 1100)
          const fet = { viperFet: true, viperThreshold: -25, viperRatio: 6 }
          for (const [key, value] of Object.entries({
            viperKnee: 15,
            viperMakeup: 5,
            viperKneeGain: 90,
            viperAdapt: 650,
            viperCrest: 6,
            viperAutoAttack: true,
            viperAutoRelease: true,
            viperAutoKnee: true,
            viperAutoGain: true
          }))
            color('FET ' + key, { ...fet, [key]: value })
          color('mono spatial', {
            mono: true,
            viperBalance: 75,
            viperField: 80,
            viperRoom: 'hall',
            viperSurround: 80
          })
          color('gain stack', {
            ...fet,
            viperAutoGain: true,
            viperAgc: 100,
            viperMaxGain: 8,
            compress: true,
            threshold: -18,
            ratio: 3,
            replay: true,
            albumGain: false
          })
          color('dual reverb', {
            reverb: 30,
            echo: 0.35,
            viperVerb: true,
            viperReverbWet: 70,
            viperDry: 60,
            viperRoom: 'stage'
          })
          color('dual equalizer', {
            eq: Array(10).fill(6),
            viperEq: true,
            viperBands: Array(10).fill(8),
            viperBass: 16,
            viperClarity: 12,
            viperCeiling: -4,
            limiter: true
          })
          color('shared ceiling', { ...hot, viperCeiling: -6, limiter: true })
          color('guard priority', { ...hot, viperCeiling: 0, limiter: true })
          color('scene and ears', {
            soundScene: 'cinema',
            surround: 75,
            punch: 72,
            deviceVoice: 'buds',
            earEnabled: true,
            earCurve: Array(12).fill(2),
            viperRoom: 'cinema',
            viperBass: 11,
            viperClarity: 6,
            viperVerb: true,
            limiter: true
          })
        }
      }
    }
  }
  add('echo', { echo: 0.4, echoDelay: 219, echoFeedback: 30 }, 830)
  add('reverb', { reverb: 35, room: 70, reverbFeedback: 40 }, 640)
  if ('viperEnabled' in initial.prefs)
    add(
      'stack enhanced',
      {
        ...hot,
        viperEnabled: true,
        viperBass: 9,
        viperClarity: 5,
        viperTrim: 0,
        viperTube: 20,
        limiter: true
      },
      650
    )
  add('FIR overload', { fir: true, taps: [5, 5, 4], stereo: 100 }, 520)
  add('FIR limiter', { fir: true, taps: [5, 5, 4], stereo: 100, limiter: true }, 500)
  add('stack', hot, 500)
  add('stack limiter', { ...hot, limiter: true }, 500)
  add('master bypass', { ...hot, effectsOn: false }, 970)
  // Exercise optional device correction via the normal, local VDC import.
  // Keep it separate because the base build does not ship this module.
  async function corrections() {
    assert.ok('ddcEnabled' in initial.prefs, 'DDC is unavailable in this build')
    async function importVdc(name, c) {
      const reply = await w.evaluate(
        ({ name, c }) =>
          window.light.ddcLibrary({
            action: 'vdc',
            name: name + '.vdc',
            text: 'SR_44100:' + c + '\nSR_48000:' + c
          }),
        { name, c }
      )
      assert.ok(reply.added, reply.error)
      return reply.added
    }
    const filter = await importVdc('Lowpass', '0.05,0,0,0.95,0')
    const lift = await importVdc('Lift', '1.5,0,0,0,0')
    const enabled = { ddcEnabled: true, ddcId: lift, ddcHeadroom: false }
    return [
      { name: 'ddc filter', patch: { ...enabled, ddcId: filter }, wait: 630 },
      { name: 'ddc boost', patch: enabled, wait: 420 },
      { name: 'ddc compensated', patch: { ...enabled, ddcHeadroom: true }, wait: 420 },
      { name: 'ddc stack', patch: { ...hot, ...enabled, limiter: true }, wait: 630 },
      { name: 'ddc bypass', patch: { ...enabled, effectsOn: false }, wait: 1100 }
    ]
  }
  let selected = calibration ? await corrections() : cases
  if (rack) {
    assert.ok('viperEq' in initial.prefs && 'ddcEnabled' in initial.prefs)
    const ddc = await corrections()
    selected = cases.filter((c) => /^(viper\/|profile\/|stack enhanced|master bypass)/.test(c.name))
    selected.push(...ddc, {
      name: 'viper/DDC + EQ + FIR',
      patch: {
        ...ddc[3].patch,
        viperEnabled: true,
        viperEq: true,
        viperBands: Array(10).fill(4),
        viperCeiling: -3
      },
      wait: 700
    })
  }
  // Confirm the limiter has released on the sustained signal before
  // measuring the independent transient reference. A seek resets the DSP
  // but can still drain an already-rendered block from the media graph.
  if (rack) selected.push({ name: 'return to unity', patch: {}, wait: 1050 })
  if (bassAudit) {
    const bass = selected.find((c) => c.name === 'viper/bass-subwoofer')
    assert.ok(bass)
    selected = [
      bass,
      { name: 'subwoofer@30', wait: 460, patch: { ...bass.patch, viperBassHz: 30, viperBass: 17 } },
      {
        name: 'subwoofer hot',
        wait: 460,
        patch: {
          ...bass.patch,
          viperBassHz: 85,
          viperBass: 17,
          viperEq: true,
          viperBands: Array(10).fill(6),
          viperCeiling: -3,
          limiter: true
        }
      },
      ...selected.filter((c) => ['viper/gain stack', 'master bypass', 'return to unity'].includes(c.name))
    ]
  }
  // Both the complete matrix and the dedicated ViPER run compare AGC
  // against the same ReplayGain and compression chain with AGC disabled.
  const gainIndex = selected.findIndex((c) => c.name === 'viper/gain stack')
  if (rack) assert.ok(gainIndex >= 0)
  if (gainIndex >= 0) {
    const stack = selected[gainIndex]
    selected.splice(gainIndex, 0, {
      name: 'viper/gain reference',
      patch: { ...stack.patch, viperAgc: 0, viperAutoGain: false },
      wait: 720
    })
    stack.wait = 850
    if (gainAudit)
      selected = selected.filter((c) =>
        [
          'viper/auto gain',
          'viper/peak ceiling',
          'viper/gain reference',
          'viper/gain stack',
          'viper/dual reverb',
          'master bypass',
          'return to unity'
        ].includes(c.name)
      )
  }
  if (focus) {
    const retained = selected.filter(c => [
      'viper/tube','viper/dual reverb','viper/mono spatial','viper/speaker priority',
      'viper/peak ceiling','viper/guard priority','master bypass','return to unity'
    ].includes(c.name))
    selected = []
    const probe = (name, values, wait = 520) => selected.push({
      name, wait, patch: {viperEnabled:true, viperReference:true, viperTrim:0, viperClarity:0, viperBass:0, ...values}
    })
    probe('tube reference',{viperTube:50})
    probe('tube legacy',{viperTube:50,viperReference:false})
    for (const viperRoom of ['near','studio','stage','hall','cinema']) {
      probe('phones/'+viperRoom,{viperRoom})
      probe('timed/'+viperRoom,{viperRoom,viperLatency:true})
    }
    const room = {viperVerb:true,viperDamping:30,viperDry:75,viperReverbWet:40}
    for (let i = 0; i <= 10; i++)
      probe('room/'+i,{...room, viperArea:i,viperRoomWidth:i},i >= 8 ? 1500 : 730)
    probe('dry only',{...room, viperReverbWet:0, viperDry:50},1250)
    const stack={...room,viperArea:10,viperRoomWidth:10,reverb:30,viperReverbWet:70,viperDry:60}
    probe('stack/room',{...stack},1600)
    probe('stack/echo',{...stack,reverb:0,echo:0.35},1500)
    probe('stack/full',{...stack,echo:0.35,viperRoom:'stage',viperLatency:true},1600)
    probe('stack/extreme',{...stack,echo:0.6,viperReverbWet:100,viperTrim:6,limiter:true},1600)
    probe('stack/lower ceiling',{...stack,echo:0.35,viperCeiling:-6},1200)
    probe('stack/legacy',{...stack,viperReference:false,echo:0.35},1100)
    probe('stack/recovered',{},1400)
    selected.push(...retained)
  }
  const keys = [...new Set(selected.flatMap((c) => Object.keys(c.patch)))]
  const reset = Object.fromEntries(keys.map((k) => [k, initial.prefs[k]]))
  await w.waitForTimeout(380)
  let flat = await capture()
  console.log('meter', flat.rms)
  assert.ok(flat.rms > 0.02, JSON.stringify(flat))
  if (interrupt) {
    const { checkInterruption } = await import('./viper-interruption.mjs')
    return checkInterruption({ w, read, send, capture, initial, native, results, flat })
  }
  const failed = []
  const compare = async ({ name, patch, wait }) => {
    await send({ type: 'settings', patch: { ...reset, ...patch } })
    await w.waitForTimeout(wait)
    const state = await read()
    checkPlayback(state, name)
    for (const [k, v] of Object.entries(patch)) assert.deepEqual(state.prefs[k], v, name + ' ' + k)
    const m = await capture()
    const response = Math.max(
      ...m.bands.map((x, i) => Math.abs(20 * Math.log10((x + 1e-5) / (flat.bands[i] + 1e-5))))
    )
    const db = 20 * Math.log10(m.rms / flat.rms)
    const side = m.side / flat.side
    const harmonic = m.harmonic - flat.harmonic
    const row = {
      name,
      peak: m.peak,
      reconstructed: m.reconstructed,
      db,
      response,
      side,
      harmonic,
      rate: m.hz,
      route: state.outputInfo || 'Web Audio'
    }
    const tolerance = format === 'hls' ? 0.22 : 0.1
    const near = (a, b) => Math.abs(a - b) < tolerance
    const ear = (ch) =>
      m.bands.slice(tones.length * ch, tones.length * (ch + 1)).reduce((s, x) => s + x * x, 0)
    const checks = {
      'ddc filter': m.bands[8] < flat.bands[8] * 0.1 && m.bands[0] > flat.bands[0] * 0.93,
      'ddc boost': near(db, 20 * Math.log10(1.5)),
      'ddc compensated': near(db, 20 * Math.log10(1.5) - 3.6),
      'ddc stack': m.peak <= 0.944061 && m.peak > 0.9,
      'ddc bypass': Math.abs(db) < 0.1 && Math.abs(side - 1) < 0.05,
      'control/punch': db > 0.75 && m.peak > flat.peak * 1.05,
      'return to unity': Math.abs(db) < 0.1 && Math.abs(side - 1) < 0.03,
      'burst flat': Math.abs(db) < 0.1 && Math.abs(side - 1) < 0.05,
      'viper/viperExciter': state.prefs.viperReference
        ? harmonic > 0.00001 && m.bands[10] > flat.bands[10] * 1.25
        : harmonic > 0.001,
      'viper/EQ Flat': Math.abs(db) < 0.1 && Math.abs(side - 1) < 0.02,
      'viper/IR half': state.prefs.viperReference ? side > 0.28 && side < 0.74 : side < 0.002,
      'viper/IR high': state.prefs.viperReference ? side > 0.11 && side < 0.29 : side > 0.2 && side < 0.97,
      'viper/left balance': ear(0) > 10 * ear(1),
      'viper/right balance': ear(1) > 10 * ear(0),
      'viper/output boost': near(db, 3),
      'viper/room dry': near(db, state.prefs.viperReference ? 0 : -6.0206),
      'intersample/gain': m.reconstructed?.sinc16 > 0.91 && m.reconstructed.sinc16 < 0.955,
      'intersample/linked': m.reconstructed?.sinc16 > 0.45 && m.reconstructed.sinc16 < 0.51,
      'intersample/room': m.reconstructed?.sinc16 > 0.2 && m.reconstructed.sinc16 < 0.86,
      'tube reference': Math.abs(db) < 0.1 && Math.abs(harmonic) < 0.00015,
      'tube legacy': Math.abs(harmonic) > 0.0003,
      'dry only': near(db, 0),
      'viper/dual reverb': response > 1 && m.peak <= 0.841396,
      'stack/recovered': Math.abs(db) < 0.1 && Math.abs(side - 1) < 0.03,
      'stack/lower ceiling': response > 1 && m.peak <= 0.501188,
      'viper/mono spatial': side < 0.002,
      'viper/dual equalizer': m.peak <= 0.630959 && m.peak > 0.57,
      'viper/shared ceiling': m.peak <= 0.501188 && m.peak > 0.46,
      'viper/guard priority': m.peak <= 0.944061 && m.peak > 0.9,
      'viper/DDC + EQ + FIR': m.peak <= 0.707947 && m.peak > 0.64,
      'viper/scene and ears': m.peak <= 0.944061 && response > 1,
      'viper/small speaker': m.bands[0] < flat.bands[0] * 0.2,
      'viper/speaker priority': m.bands[0] < flat.bands[0] * 0.3,
      'subwoofer@30': response > 1,
      'subwoofer hot': m.peak <= 0.707947 && m.peak > 0.65 && response > 1,
      'viper/peak ceiling': m.peak <= 0.252 && m.peak > 0.15,
      'viper/trim': near(db, -7),
      'viper/auto gain': db > 0.6,
      'viper/gain reference': db < -5 && m.peak < 0.8,
      'viper/gain stack':
        results.at(-1)?.name === 'viper/gain reference' &&
        db - results.at(-1).db > 3 &&
        db < 3 &&
        m.peak < 0.9,
      'track gain': near(db, -6),
      'album gain': near(db, -3),
      'left ear': ear(0) > 1.35 * ear(1),
      'right ear': ear(1) > 1.35 * ear(0),
      pan: ear(0) > 2 * ear(1),
      mono: side < 0.002,
      width: Math.abs(side - 1.85) < 0.05,
      'center cancellation': db < -3 && Math.abs(side - 1) < 0.05,
      tape: response > 14,
      pitch: response > 10,
      'flat EQ': Math.abs(db) < 0.1 && Math.abs(side - 1) < 0.05,
      compress: db < -2,
      'stack enhanced': m.peak <= 0.944061 && db < 12,
      'FIR overload': m.peak > 0.87 && m.peak <= 0.944061,
      'FIR limiter': m.peak <= 0.944061 && m.peak > 0.9,
      'stack limiter': m.peak <= 0.944061,
      'master bypass': Math.abs(db) < 0.1 && Math.abs(side - 1) < 0.05
    }
    if (name.startsWith('timed/')) {
      const prev = results.at(-1)
      checks[name] = prev?.name === name.replace('timed/', 'phones/') &&
        Math.abs(prev.db - db) < tolerance && Math.abs(prev.side - side) < 0.04
    }
    if (name.startsWith('room/'))
      checks[name] = m.peak <= 0.944061 && (response > 0.55 || Math.abs(side - 1) > 0.04)
    if (name.startsWith('stack/') && !(name in checks))
      checks[name] = m.peak <= 0.841396 && response > 1
    const ok =
      Number.isFinite(response + db + side) &&
      (!spaceAudit || (m.reconstructed.itu4 < 1 && m.reconstructed.sinc16 < 1)) &&
      m.peak <= 1.000001 &&
      m.rms > 0.0001 &&
      (checks[name] ?? (response > 0.55 || Math.abs(side - 1) > 0.04))
    row.ok = ok
    results.push(row)
    if (!ok) failed.push(name)
    if (!ok || name.startsWith('stack') || name.startsWith('FIR ') || name === 'master bypass')
      console.log(
        name,
        'peak',
        m.peak.toFixed(3),
        'gain',
        db.toFixed(2),
        'max delta',
        response.toFixed(2),
        'side',
        side.toFixed(2),
        'harmonic',
        harmonic.toFixed(5)
      )
  }
  for (const c of selected) await compare(c)
  if (spaceAudit) {
    await send({ type: 'settings', patch: reset })
    await send({ type: 'seek', session: initial.session, time: 82 })
    await w.waitForFunction(() => window.players.some((p) => !p.paused && !p.seeking && p.currentTime > 82.6))
    flat = await capture()
    assert.ok(flat.reconstructed.sinc16 > 0.5 && flat.reconstructed.sinc16 < 0.8)
    const hot = {
      viperEnabled: true, viperReference: true, viperBass: 0, viperClarity: 0, viperTrim: 6, viperTube: 50
    }
    await compare({ name: 'intersample/gain', patch: hot, wait: 730 })
    await compare({ name: 'intersample/linked', patch: { ...hot, viperCeiling: -6 }, wait: 730 })
    await compare({
      name: 'intersample/room', wait: 1400,
      patch: { ...hot, viperVerb: true, viperArea: 8, viperDry: 85, viperReverbWet: 35, reverb: 20, echo: 0.2 }
    })
    await send({ type: 'settings', patch: reset })
    await send({ type: 'seek', session: initial.session, time: 102 })
    await w.waitForFunction(() => window.players.some((p) => !p.paused && !p.seeking && p.currentTime > 102.6))
    flat = await capture()
  }
  await send({ type: 'settings', patch: reset })
  await send({ type: 'seek', session: (await read()).session, time: duration - 6 })
  for (let i = 0; i < 75; i++) {
    if (
      await w.evaluate(
        (time) => window.players.some((el) => !el.paused && !el.seeking && el.currentTime > time),
        duration - 5.5
      )
    )
      break
    await w.waitForTimeout(50)
  }
  const steady = flat
  flat = await capture()
  assert.ok(flat.rms < steady.rms * 0.65 && flat.rms > 0.02, 'expected the attack section after seeking')
  await compare({ name: 'burst flat', patch: {}, wait: 380 })
  await compare({ name: 'control/punch', patch: { punch: 100 }, wait: 530 })
  console.log(
    'RESULT',
    format,
    output,
    results.length - failed.length,
    '/',
    results.length,
    'failed',
    failed
  )
  assert.deepEqual(failed, [])
}

try {
  await measure()
} finally {
  await app.close()
  releaseOutput()
  profile.remove()
  writeFileSync(
    join(
      scratch,
      format +
        '-' +
        output +
        (interrupt ? '-interruption' : '') +
        (startAudit ? (natural ? '-live' : rejectFirstRead ? '-retry' : '-cold') : '') +
        (deviceIndex ? '-device-' + deviceIndex : '') +
        (formats ? '-formats' + (restart ? '-restart' : '') : sweep
          ? sceneSweep ? '-scene-sweep' : '-sweep'
          : calibration
            ? '-ddc'
            : bassAudit
              ? '-viper-bass'
              : rack
                ? gainAudit
                  ? '-viper-gain'
                  : levelAudit ? '-viper-level' : spaceAudit ? '-viper-space' : focus ? '-viper-focus' : '-viper'
                : quick
                  ? '-quick'
                  : '') +
        '.json'
    ),
    JSON.stringify(results, null, 2)
  )
}

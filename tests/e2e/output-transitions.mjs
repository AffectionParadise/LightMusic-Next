import { repeatFixture } from '../helpers/repeat-fixture.mjs'
import { verifyRouting } from './audio-route.mjs'
import { _electron as electron } from 'playwright'
import { reserveAudioOutput } from '../helpers/audio-output.mjs'
import { mkdtempDisposableSync, writeFileSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-audio-'))
const dir = profile.path
const ids = ['a', 'b', 'c', 'd'].map((c) => c.repeat(64))
const weak = process.argv.includes('--weak')
const fixtures = {}
const routing = process.argv.includes('--devices')
const smart = process.argv[3]==='mix'
const repeat = smart && process.argv.includes('--repeat')
const quietOutro = repeat && process.argv.includes('--quiet-outro')
const missPlan = repeat && process.argv.includes('--miss-plan')
const failRepeat = repeat && process.argv.includes('--retry-preload')
const lossless = repeat && process.argv.includes('--lossless')
const aac = repeat && Number(process.argv.find(arg => arg.startsWith('--aac='))?.slice(6) || 0)
const mp3 = repeat && Number(process.argv.find(arg => arg.startsWith('--mp3='))?.slice(6) || 0)
const downgrade = (aac || mp3) && process.argv.includes('--downgrade')
const continuous = repeat && process.argv.includes('--continuous')
const switchCurrent = repeat && process.argv.includes('--switch-current')
const manual = repeat && process.argv.includes('--manual')
const qq = repeat && (manual || switchCurrent || process.argv.includes('--qq'))
const longRepeat = repeat && (lossless || process.argv.includes('--long'))
if (failRepeat) assert.ok(qq && longRepeat && !continuous && !manual && !switchCurrent &&
  process.argv.includes('--no-replay') && !process.argv.includes('--disk'), 'use --qq --long --no-replay for the preload retry')
const duration = longRepeat ? 185.4285 : smart ? 24 : routing ? 30 : weak ? 6 : 4,
  rate = 48000
function tone(id, frequency) {
  const path = join(dir, id + '.wav')
  const data = Buffer.alloc(rate * 2 * duration + 44)
  data.write('RIFF')
  data.writeUInt32LE(data.length - 8, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(1, 22)
  data.writeUInt32LE(rate, 24)
  data.writeUInt32LE(rate * 2, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(data.length - 44, 40)
  for (let i = 0; i < rate * duration; i++)
    data.writeInt16LE(
      Math.round(
        // Different head and tail tones make an overlap measurable even on a self-transition.
        (smart ? 5000 : 10000) * Math.sin((i * 2 * Math.PI * (repeat && i < rate * duration / 2 ? 880 : frequency)) / rate) +
          (smart
            ? 16000 *
              Math.exp(-((i / rate) % (60 / (frequency === 880 ? 117 : 120))) * 38) *
              Math.cos((2 * Math.PI * 100 * i) / rate)
            : 0)
      ),
      44 + i * 2
    )
  if (quietOutro && frequency === 440) data.fill(0, 44 + Math.round(rate * (duration - 3)) * 2)
  writeFileSync(path, data)
  return {
    id,
    path,
    filename: id + '.wav',
    title: 'Test ' + frequency,
    artist: 'Test',
    album: 'Tones',
    format: 'WAV',
    duration,
    qualityChecked: true
  }
}
import { execFileSync } from 'node:child_process'
const output = process.argv[2] || 'browser'
assert.ok(['browser', 'shared', 'exclusive'].includes(output))
const kind = process.argv[3]
const converted = kind === 'pcm' || (smart && process.argv.includes('--pcm-mix'))
const stems = smart && process.argv.includes('--stems')
const segmented = !smart && kind !== 'wav' && !converted
function aiff(id, frequency) {
  const track = tone(id, frequency)
  const samples = readFileSync(track.path).subarray(44).swap16()
  const head = Buffer.alloc(54)
  head.write('FORM')
  head.writeUInt32BE(samples.length + 46, 4)
  head.write('AIFFCOMM', 8)
  head.writeUInt32BE(18, 16)
  head.writeUInt16BE(1, 20)
  head.writeUInt32BE(samples.length / 2, 22)
  head.writeUInt16BE(16, 26)
  // Extended precision sample rate, 48000 Hz.
  head.writeUInt16BE(0x400e, 28)
  head.writeUInt16BE(48000, 30)
  head.write('SSND', 38)
  head.writeUInt32BE(samples.length + 8, 42)
  const filename = id + '.aiff',
    path = join(dir, filename)
  writeFileSync(path, Buffer.concat([head, samples]))
  return { ...track, filename, path, format: 'AIFF' }
}
function playlist(id, hz, sampleRate) {
  const gst = resolve('resources/gstreamer')
  const bin = join(gst, 'bin')
  const filename = hz + '.mp4'
  execFileSync(
    join(bin, 'gst-launch-1.0.exe'),
    [
      '-q',
      'audiotestsrc',
      'wave=sine',
      'volume=0.3',
      'freq=' + hz,
      'samplesperbuffer=1024',
      'num-buffers=' + Math.round((duration * sampleRate) / 1024),
      '!',
      'audio/x-raw,format=F32LE,channels=1,rate=' + sampleRate,
      '!',
      'avenc_aac',
      '!',
      'aacparse',
      '!',
      'mp4mux',
      'fragment-duration=500',
      '!',
      'filesink',
      'location=' + filename
    ],
    {
      cwd: dir,
      windowsHide: true,
      timeout: 15000,
      env: {
        ...process.env,
        PATH: bin + ';' + process.env.PATH,
        GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
        GST_PLUGIN_PATH: '',
        GST_REGISTRY_FORK: 'no',
        GST_REGISTRY: join(dir, 'g.bin')
      }
    }
  )
  const data = readFileSync(join(dir, filename))
  const cuts = []
  for (let offset = 0; offset + 8 <= data.length;) {
    const size = data.readUInt32BE(offset)
    assert.ok(size >= 8)
    if (data.toString('ascii', offset + 4, offset + 8) === 'moof') cuts.push(offset)
    offset += size
  }
  assert.ok(cuts.length >= 6)
  writeFileSync(join(dir, 'init' + hz + '.mp4'), data.subarray(0, cuts[0]))
  const path = join(dir, id + '.m3u8')
  const list = [
    '#EXTM3U',
    '#EXT-X-VERSION:7',
    '#EXT-X-TARGETDURATION:1',
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-MAP:URI="init' + hz + '.mp4"'
  ]
  const part = (Math.floor((0.5 * sampleRate) / 1024) * 1024) / sampleRate
  for (const [index, start] of cuts.entries()) {
    const name = hz + '-' + index + '.m4s'
    writeFileSync(join(dir, name), data.subarray(start, cuts[index + 1]))
    list.push(
      '#EXTINF:' +
        (index === cuts.length - 1
          ? ((Math.round((duration * sampleRate) / 1024) + 1) * 1024) / sampleRate - part * index
          : part
        ).toFixed(8) +
        ',',
      name
    )
  }
  writeFileSync(path, [...list, '#EXT-X-ENDLIST', ''].join('\n'))
  if (weak) {
    fixtures[hz + '.m3u8'] = readFileSync(path, 'utf8')
    for (const name of ['init' + hz + '.mp4', ...cuts.map((_, i) => hz + '-' + i + '.m4s')])
      fixtures[name] = readFileSync(join(dir, name), 'base64')
    return {
      id,
      source: 'ME',
      remote: { id: hz },
      title: 'Network ' + hz,
      artist: 'Test',
      album: '',
      format: 'ME',
      duration
    }
  }
  return {
    id,
    path,
    filename: id + '.m3u8',
    video: kind !== 'hls',
    title: 'Segmented ' + hz,
    artist: 'test',
    album: '',
    format: 'M3U8',
    duration: 0
  }
}
const tracks = ids.map((id, i) =>
  converted
    ? aiff(id, 440 * (i + 1))
    : !segmented || (kind !== 'hls' && (!i || i === 3))
      ? tone(id, 440 * (i + 1))
      : playlist(id, 440 * (i + 1), i === 1 ? 44100 : 48000)
)
const onlinePair = smart && process.argv.includes('--online-pair')
const switchPreload = onlinePair && process.argv.includes('--switch-preload')
const interrupted = onlinePair && process.argv.includes('--pause-preload')
const remoteMix = qq || onlinePair || lossless || !!aac || !!mp3 || (smart && process.argv.includes('--network-fixture'))
const sample = repeat && remoteMix ? tracks[0].path : undefined
if (remoteMix) {
  fixtures.wav = {}
  for (const i of repeat ? [0] : onlinePair ? [0, 1, 2] : [1]) {
    const rid = String(720 + i)
    if (!repeat) fixtures.wav[rid] = readFileSync(tracks[i].path).toString('base64')
    if (i === 0 && process.argv.includes('--unknown-current')) tracks[i].duration = 0
    if (i === 1 && process.argv.includes('--unknown-duration')) tracks[i].duration = 0
    ids[i] = 'KW-' + rid
    tracks[i] = { ...tracks[i], path: undefined, id: ids[i], source: 'KW', format: 'KW', remote: { id: rid } }
  }
}
if (qq) {
  ids[0] = 'QQ-003gWSqH1OFHfw'
  tracks[0] = {
    ...tracks[0], id: ids[0], source: 'QQ', format: 'QQ', remote: { id: '003gWSqH1OFHfw', mediaMid: 'fixture' },
    title: '三万孤单', artist: '那艺娜', album: '三万孤单', duration: Math.floor(duration)
  }
} else if (switchPreload) {
  ids[1] = 'QQ-second'
  tracks[1] = { ...tracks[1], id: ids[1], source: 'QQ', format: 'QQ', remote: { id: 'abc763', mediaMid: 'asset' } }
}
const queue = ids.map((id, i) => ({ id, key: 'song-' + i }))
writeFileSync(
  join(dir, 'library.json'),
  JSON.stringify({
    version: 1,
    data: Object.fromEntries(tracks.map((t) => [t.id, t])),
    queue,
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids },
      { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] }
    ],
    prefs: {
      output,
      mode: 102,
      volume: 0.35,
      autoResume: false,
      bufferSeconds: weak ? 8 : 1,
      memoryReplay: !process.argv.includes('--no-replay'),
      skipFailed: false,
      transcodeFallback: true,
      preload: true,
      autoSwitch: switchPreload || switchCurrent,
      javaResolvers: false,
      connectionRetries: 2,
      transition: 'gapless',
      reduce: true,
      hotSearch: false,
      suggest: false
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: dir, LIGHTMUSIC_TEST_OUTPUT: '1', ...(smart?{LIGHTMUSIC_TEST_WINDOWS:'hidden'}:{}) }
delete env.ELECTRON_RUN_AS_NODE
const releaseOutput = await reserveAudioOutput()
let origin
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  app.process().stderr.on('data', (c) => {
    if (/WASAPI/.test(String(c))) console.log(String(c).slice(0, 240))
  })
  const failNext = onlinePair && process.argv.includes('--fail-preload')
  if (sample) origin = await repeatFixture(dir, sample, rate, { lossless, aac, mp3 })
  if (remoteMix)
    await app.evaluate((_, { encoded, interrupted, failNext, switchPreload, switchCurrent, qq, duration, origin }) => {
      const audio = Object.fromEntries(
        Object.entries(encoded).map(([id, wav]) => [id, Buffer.from(wav, 'base64')])
      )
      globalThis.mixReads = []
      globalThis.mixProbes = []
      const request = globalThis.fetch.bind(globalThis)
      const suffix = origin ? origin.slice(origin.lastIndexOf('.')) : '.wav'
      globalThis.fetch = async (input, options) => {
        const u = new URL(input.url || input)
        if ((switchPreload || qq) && u.host === 'u.y.qq.com') {
          const songmid = qq ? '003gWSqH1OFHfw' : 'abc763'
          if (qq && !switchCurrent) return Response.json({ code: 0, req: { code: 0, data: {
            sip: ['https://isure.stream.qqmusic.qq.com/'], midurlinfo: [{ songmid, result: 0, purl: '720' + suffix }]
          } } })
          return Response.json({ code: 0, req: { code: 0, data: { midurlinfo: [{ songmid, errtype: 1 }] } } })
        }
        if (qq && u.host === 'search.kuwo.cn')
          return Response.json({ abslist: [
            { MUSICRID: 'MUSIC_720', NAME: '三万孤单', ARTIST: '那艺娜', ALBUM: '三万孤单', DURATION: Math.floor(duration) }
          ] })
        if (switchPreload && u.host === 'search.kuwo.cn')
          return Response.json({
            abslist: [
              { MUSICRID: 'MUSIC_720', NAME: 'Test 880', ARTIST: 'Another artist', ALBUM: 'Tones', DURATION: 24 },
              { MUSICRID: 'MUSIC_721', NAME: 'Test 880', ARTIST: 'Test', ALBUM: 'Tones', DURATION: 24 }
            ]
          })
        if (u.host === 'mobi.kuwo.cn') {
          const rid = u.searchParams.get('rid')
          if (failNext && rid === '721') return Response.json({ code: 407, msg: 'Region unavailable' })
          return Response.json({
            code: 200,
            data: { rid, duration, url: 'https://cdn.kuwo.cn/' + rid + suffix }
          })
        }
        const rid = u.pathname.slice(1, -suffix.length)
        if (origin && rid === '720' && ['cdn.kuwo.cn', 'isure.stream.qqmusic.qq.com'].includes(u.host)) {
          const range = new Headers(options?.headers).get('range')
          return request(origin, { signal: options?.signal, headers: range ? { range } : {} })
        }
        const wav = audio[rid]
        if (!['cdn.kuwo.cn', 'isure.stream.qqmusic.qq.com'].includes(u.host) || !wav) return new Response(null, { status: 404 })
        const match = new Headers(options?.headers).get('range')?.match(/^bytes=(\d+)-(\d*)$/)
        const from = Number(match?.[1] || 0),
          to = Math.min(wav.length - 1, Number(match?.[2] || wav.length - 1))
        const headers = new Headers({
          'content-type': 'audio/wav',
          'content-length': String(to - from + 1),
          'accept-ranges': 'bytes'
        })
        if (match) headers.set('content-range', 'bytes ' + from + '-' + to + '/' + wav.length)
        if (to === 1023) globalThis.mixProbes.push(rid)
        else globalThis.mixReads.push(rid)
        const body = wav.subarray(from, to + 1)
        const init = { status: match ? 206 : 200, headers }
        if (!interrupted) return new Response(body, init)
        // Keep both responses in flight across pause and resume.
        let offset = 0
        return new Response(new ReadableStream({
          async pull(controller) {
            if (offset >= body.length) return controller.close()
            await new Promise((done) => setTimeout(done, 18))
            controller.enqueue(body.subarray(offset, offset + 65536))
            offset += 65536
          }
        }), init)
      }
    }, { encoded: fixtures.wav, interrupted, failNext, switchPreload, switchCurrent, qq, duration, origin: origin?.url })
  if (weak)
    await app.evaluate((_, parts) => {
      globalThis.failures = 0
      globalThis.segments = 0
      const seen = new Map()
      globalThis.fetch = async (input) => {
        const u = new URL(input.url || input),
          name = u.pathname.slice(1)
        if (u.host !== 'www.missevan.com') return new Response(null, { status: 404 })
        const wait = (ms) => new Promise((done) => setTimeout(done, ms))
        await wait(100 + (globalThis.segments % 4) * 27)
        if (name === 'sound/getsound') {
          const id = u.searchParams.get('soundid')
          return Response.json({
            success: true,
            info: { sound: { id, soundurl: u.origin + '/' + id + '.m3u8' } }
          })
        }
        if (!Object.hasOwn(parts, name)) return new Response(null, { status: 404 })
        if (name.endsWith('.m3u8')) return new Response(parts[name])
        globalThis.segments++
        const n = seen.get(name) || 0
        seen.set(name, n + 1)
        if (name.endsWith('-2.m4s') && n % 2 === 0) {
          globalThis.failures++
          return new Response(null, { status: 503 })
        }
        const bytes = Buffer.from(parts[name], 'base64')
        await wait(bytes.length / 48)
        return new Response(bytes, { headers: { 'Content-Type': 'audio/mp4' } })
      }
    }, fixtures)
  const w = await app.firstWindow()
  // Record AudioParam scheduling as well as the mixed PCM. Relative signal
  // thresholds alone are sensitive to peaks in a compressed test tone.
  const recordRamps = () => {
    const original = AudioParam.prototype.linearRampToValueAtTime
    window.ramps = []
    AudioParam.prototype.linearRampToValueAtTime = function (value, end) {
      window.ramps.push([value, end])
      return original.call(this, value, end)
    }
  }
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const state = () => w.evaluate(() => window.light.initial())
  const wait = async (fn) => {
    const deadline = Date.now() + 19000
    do {
      const s = await state()
      if (s.error || s.outputFallback || s.prefs.output !== output)
        throw Error(JSON.stringify([s.error, s.outputInfo, s.prefs.output, s.time]))
      if (fn(s)) return s
      await w.waitForTimeout(55)
    } while (Date.now() < deadline)
    const s = await state()
    throw Error(
      'time out ' +
        JSON.stringify([
          s.outputInfo,
          s.autoMix?.status,
          s.current,
          s.session,
          s.time,
          s.duration,
          s.transitionFrom,
          s.playing,
          s.error
        ])
    )
  }
  await w.waitForSelector('main')
  if (output === 'browser' || repeat) {
    await w.addInitScript((browser) => {
      window.framesAudio = []
      window.testDecks = []
      const original = AudioNode.prototype.connect
      AudioNode.prototype.connect = function (dest, ...args) {
        if (this instanceof MediaElementAudioSourceNode && dest instanceof GainNode &&
            !window.testDecks.some(deck => deck.el === this.mediaElement))
          window.testDecks.push({ el: this.mediaElement, volume: dest.gain })
        if (browser && dest instanceof AudioDestinationNode && this instanceof GainNode) {
          const context = this.context
          const probe = context.createScriptProcessor(512, 1, 1)
          window.testProbe = probe
          probe.onaudioprocess = (e) => {
            const samples = e.inputBuffer.getChannelData(0)
            function energy(hz) {
              let a = 0,
                b = 0
              for (let j = 0; j < samples.length; j++) {
                const r = (2 * Math.PI * j * hz) / context.sampleRate
                a += samples[j] * (1 - Math.cos((2 * Math.PI * j) / (samples.length - 1))) * Math.sin(r)
                b += samples[j] * (1 - Math.cos((2 * Math.PI * j) / (samples.length - 1))) * Math.cos(r)
              }
              return Math.hypot(a, b) / samples.length
            }
            window.framesAudio.push([e.playbackTime, energy(440), energy(880), energy(1320), energy(1760)])
          }
          original.call(this, probe)
          original.call(probe, dest)
        }
        return original.call(this, dest, ...args)
      }
    }, output === 'browser')
    await w.reload()
    await w.waitForSelector('main')
  }
  if (output !== 'browser') {
    // Inspect actual mixed samples then silence the payload before the real
    // WASAPI subprocess. No mock output or changes to the system volume.
    await app.evaluate(({ ipcMain }) => {
      globalThis.blocks = []
      ipcMain.prependListener('pcm', (e, token, rate, bytes) => {
        const x = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
        const energy = (hz) => {
          let a = 0,
            b = 0
          for (let j = 0; j < 512; j++) {
            const r = (2 * Math.PI * j * hz) / rate
            a += x[j * 2] * (1 - Math.cos((2 * Math.PI * j) / 511)) * Math.sin(r)
            b += x[j * 2] * (1 - Math.cos((2 * Math.PI * j) / 511)) * Math.cos(r)
          }
          return Math.hypot(a, b) / 512
        }
        globalThis.blocks.push([
          (globalThis.blocks.length * 512) / rate,
          energy(440),
          energy(880),
          energy(1320),
          energy(1760),
          token,
          performance.now()
        ])
        bytes.fill(0)
      })
    })
  }
  // Record actual decode readiness before each handoff. Force Chromium to
  // reject AIFF even on builds that can play it, but use the real PCM converter.
  await w.evaluate((pcm) => {
    const media = HTMLMediaElement.prototype
    const src = Object.getOwnPropertyDescriptor(media, 'src')
    window.queueLoads = []
    Object.defineProperty(media, 'src', {
      ...src,
      set(value) {
        const url = String(value)
        if (pcm && url.startsWith('light://media/')) return src.set.call(this, 'data:audio/wav,invalid')
        const record = {
          scheme: url.split(':')[0],
          type: url.split('/')[2],
          at: performance.now(),
          ready: 0
        }
        window.queueLoads.push(record)
        this.addEventListener('canplay', () => (record.ready = performance.now()), { once: true })
        return src.set.call(this, value)
      }
    })
  }, converted)
  await w.evaluate(recordRamps)
  await wait((s) => ids.every((id) => s.tracks[id] && !s.tracks[id].video))
  // Exercise the actual end event, including stop, repeat, an edit while the
  // spare deck is ready, wrap-around and both shuffle policies.
  if (['wav', 'pcm', 'hls'].includes(kind)) {
    for (const [mode, round] of [[100, true], [101, true], [102, true], [103, true], [104, true], [104, false]]) {
      const index = mode === 103 ? 3 : 0
      await send({ type: 'stop' })
      await send({ type: 'settings', patch: { mode, transition: 'normal', shuffleRoundNoRepeat: round, preload: mode !== 102 } })
      await w.evaluate(() => { window.queueLoads = [] })
      await send({ type: 'play', ids, index })
      let first = await wait((s) => s.playing && s.queue[index]?.key === s.current && s.time > 0.35 && s.duration > 2)
      const ready = (n) => w.waitForFunction((n) => window.queueLoads.filter((d) => d.ready).length >= n, n, { timeout: 2500 })
      if (mode === 100) assert.equal(first.nextKey, undefined)
      if (mode === 101) assert.equal(first.nextKey, first.current)
      if (mode === 103) assert.equal(first.next, ids[0])
      if (mode === 104) assert.notEqual(first.nextKey, first.current)
      if (mode === 102) {
        assert.equal(first.next, ids[1])
        assert.equal(await w.evaluate(() => window.queueLoads.filter((d) => d.ready).length), 1)
        await send({ type: 'settings', patch: { preload: true } })
        await ready(2)
        const key = first.queue[3].key
        await send({ type: 'queueEdit', action: 'next', keys: [key] })
        first = await wait((s) => s.nextKey === key)
        await ready(3)
      } else if (mode >= 103) await ready(2)
      await send({ type: 'seek', session: first.session, time: first.duration - 0.5 })
      const after = await wait((s) => mode === 100 ? !s.playing : s.session !== first.session && s.time > 0.12)
      if (mode !== 100) assert.equal(after.current, first.nextKey)
      if (mode >= 102) assert.equal(after.transitionFrom, first.session, 'ordinary preload ' + mode)
      if (mode === 102) {
        assert.equal(after.next, ids[1])
        await send({ type: 'previous' })
        await wait((s) => s.current === first.current && s.time > 0.1)
        await send({ type: 'next' })
        await wait((s) => s.current === after.current && s.time > 0.1)
      }
      console.log('PASS order', mode, round)
    }
    await send({ type: 'stop' })
    await send({ type: 'settings', patch: { mode: 102, shuffleRoundNoRepeat: true } })
  }
  if (repeat) {
    const native = output !== 'browser'
    const s16 = process.argv.includes('--s16')
    if (s16) assert.ok(native, '--s16 requires WASAPI output')
    if (missPlan) assert.ok(quietOutro && longRepeat && !continuous, 'use --long --quiet-outro without --continuous')
    const openings = async () => JSON.parse(await send({ type: 'streamMetrics' })).outputOpenings
    for (const transition of ['crossfade', 'automix']) {
      const fade = longRepeat ? 5 : 3
      const beforePlay = native && await openings()
      await send({ type: 'settings', patch: {
        ...(s16 ? { depth: 'S16LE' } : {}),
        transition, mode: 101, crossfadeSeconds: fade, mixMax: missPlan ? 32 : 8, mixStyle: 'balanced',
        mixAlbum: true, mixStems: false, autoUpgrade: switchCurrent, diskCache: process.argv.includes('--disk'),
        preloadSeconds: 30, bufferSeconds: 0, preferLossless: false,
        playQuality: lossless ? 999000 : downgrade ? 320000 : (aac || mp3 || 320) * 1000
      } })
      await send({ type: 'play', ids, index: 0 })
      let current = await wait(s => s.playing && s.time > 0.35 && s.duration > 0 && (!switchCurrent || s.actualSource === 'KW'))
      if (manual) {
        const { session } = current
        const token = 'repeat-source'
        const choices = await w.evaluate(({ session, token }) => window.light.findSources(session, token), { session, token })
        const choice = choices.find(t => t.source === 'KW')
        assert.ok(choice)
        assert.equal(await send({ type: 'switchSource', id: choice.id, token, session }), '')
        current = await wait(s => s.handoff && s.actualSource === 'KW')
        assert.equal(current.session, session)
        if (longRepeat && !continuous) await send({ type: 'seek', session, time: current.duration - 55 })
      }
      const start = current.session
      const opened = native && await openings()
      const endpoint = current.outputInfo
      if (native) {
        assert.ok(opened > 0)
        assert.match(endpoint, /^WASAPI/)
        if (switchCurrent) assert.equal(opened, beforePlay + 1, 'failed source reopened the endpoint before playback')
        if (s16) assert.match(endpoint, /\bS16LE$/, '16-bit output fell back to a different format')
        console.log('repeat output', output, endpoint, opened)
      }
      const warmReads = origin?.reads()
      for (let round = 1; round <= (continuous ? 4 : 2); round++) {
        assert.equal(current.current, current.queue[0].key)
        assert.equal(current.nextKey, current.current)
        if (lossless) assert.match(current.actualQuality, /^FLAC/)
        if (aac) assert.match(current.actualQuality, /^M4A/)
        if (mp3) assert.match(current.actualQuality, /^MP3/)
        if (origin) console.log('served', origin.reads(), current.actualQuality)
        const scheduled = transition === 'automix'
          ? (await wait(s => s.autoMix?.status === 'ready')).autoMix.plan : undefined
        if (transition === 'automix') assert.ok(scheduled?.seconds > 0)
        const plan = missPlan ? undefined : scheduled
        let offset = 0
        if (quietOutro && !plan) {
          const measured = scheduled
            ? (await state()).autoMix.fallbackFade
            : (await wait(s => s.repeatFade?.session === current.session)).repeatFade
          offset = measured.offset
          assert.ok(offset >= 2.5 && offset <= 3, 'missed the quiet ending')
        }
        const exit = plan?.exit ?? current.duration - fade - offset
        if (scheduled && missPlan) assert.ok(exit - 1.5 > scheduled.exit + 0.2, 'seek must miss the beat window')
        console.log('repeat', transition, current.actualSource, current.duration, plan?.kind, exit)
        if (native) await app.evaluate(() => { globalThis.blocks = [] })
        else await w.evaluate(() => { window.framesAudio = [] })
        if (continuous) {
          // Observe natural boundaries without triggering seek's overlap reset.
          for (let mark = 10; mark < exit; mark += 10) {
            const at = await wait(s => s.session !== current.session || s.time >= mark)
            assert.equal(at.session, current.session)
          }
        } else {
          if (failRepeat && round === 1) origin.failNextRead()
          await send({ type: 'seek', session: current.session, time: exit - 1.5 })
        }
        const mid = await wait(s => s.session !== current.session)
        assert.equal(mid.current, current.current)
        assert.equal(mid.transitionFrom, current.session, 'repeat restarted without the prepared deck')
        assert.equal(mid.pcmSession, start)
        assert.equal(mid.handoff, undefined)
        if (switchCurrent || manual) {
          assert.equal(mid.queue[0].id, ids[0])
          assert.equal(mid.actualSource, 'KW')
          assert.equal(mid.actualRecording.id, current.actualRecording.id)
          assert.ok(mid.actualQuality)
        }
        if (plan) assert.ok(mid.time >= plan.entry + plan.seconds * 0.4, 'AutoMix fell back to a hard restart or fixed fade')
        if (scheduled && missPlan) assert.ok(mid.time < 0.5, 'late seek must use the fixed ramp from the intro')
        const length = plan?.seconds ?? fade
        current = await wait(s => s.time > (plan?.entry ?? 0) + length + 0.6)
        const decks = await w.evaluate(() =>
          window.testDecks.map(({ el, volume }) => [el.paused, el.currentTime, volume.value])
        )
        const frames = native ? await app.evaluate(() => globalThis.blocks) : await w.evaluate(() => window.framesAudio)
        if (native) {
          assert.equal(mid.outputInfo, endpoint)
          assert.equal(current.outputInfo, endpoint)
          assert.equal(await openings(), opened, 'native endpoint reopened during repeat')
          assert.deepEqual([...new Set(frames.map(f => f[5]))], [start], 'native PCM session changed')
        }
        assert.equal(decks.filter(([paused]) => !paused).length, 1, 'old decoder is still playing')
        if (failRepeat) assert.equal(origin.reads(), warmReads + round + 1, 'expected just one extra preload request')
        const both = frames.filter(f => f[1] > 0.009 && f[2] > 0.009)
        const tail = frames.slice(-30)
        const rms = i => Math.sqrt(tail.reduce((n, f) => n + f[i] ** 2, 0) / tail.length)
        console.log('round', round, 'overlapping PCM frames', both.length, 'planned seconds', length, 'decks', decks, 'tail RMS', rms(1), rms(2))
        assert.ok(both.length > length * 35, 'missing sustained overlap of tail and head')
        assert.ok(rms(2) > 0.01 && rms(1) < rms(2) * 0.1 && tail.every(f => f[2] > 0.002), 'old deck did not retire')
        if ((downgrade || (lossless && plan)) && (current.prefs.diskCache || current.prefs.memoryReplay))
          assert.equal(origin.reads(), warmReads, 'repeat discarded a fresh, playable rendition')
      }
      await send({ type: 'next' })
      const skipped = await wait(s => s.current === s.queue[1].key && s.time > 0.15)
      assert.equal(skipped.actualSource, undefined)
      assert.equal(skipped.actualRecording, undefined)
      assert.equal(skipped.transitionFrom, undefined)
      await send({ type: 'stop' })
      await wait(s => !s.playing)
    }
  } else if (failNext) {
    await send({ type: 'settings', patch: { transition: 'automix', autoUpgrade: false } })
    await send({ type: 'play', ids, index: 0 })
    const failed = await wait((s) => s.autoMix?.status === 'preloadFailed' && s.time > 0.4)
    assert.equal(failed.current, failed.queue[0].key)
    assert.equal(failed.playing, true)
    assert.equal(failed.autoMix.plan, undefined)
    assert.deepEqual(await app.evaluate(() => globalThis.mixReads), ['720'])
    await send({ type: 'stop' })
    console.log('PASS online preload failure leaves the playing deck intact')
  } else if (smart) {
    const beams = process.argv.includes('--beams')
    await w.evaluate(() => {
      const Original = window.AudioWorkletNode
      window.stemStats = { created: 0, failed: 0, scheduled: 0, guard: [] }
      const post = MessagePort.prototype.postMessage
      MessagePort.prototype.postMessage = function (message, ...args) {
        if (message?.type === 'mixGuard') window.stemStats.guard.push(message.active)
        return post.call(this, message, ...args)
      }
      window.AudioWorkletNode = class extends Original {
        constructor(ctx, name, options) {
          super(ctx, name, options)
          if (name !== 'light-stems') return
          window.stemStats.created++
          this.addEventListener('processorerror', () => window.stemStats.failed++)
          const progress = this.parameters.get('progress')
          const ramp = progress.linearRampToValueAtTime.bind(progress)
          progress.linearRampToValueAtTime = (value, time) => {
            if (time > ctx.currentTime + 0.08) window.stemStats.scheduled++
            return ramp(value, time)
          }
        }
      }
    })
    await send({
      type: 'settings',
      patch: {
        transition: 'automix',
        mixRing: true,
        mixCard: true,
        followSystemMotion: false,
        reduce: !beams,
        mixAlbum: false,
        mixStems: stems,
        mixMax: 8,
        mixStyle: 'dj',
        mode: 102,
        autoUpgrade: false,
        diskCache: false
      }
    })
    await send({ type: 'play', ids, index: 0 })
    if (interrupted) {
      await wait((s) => s.time > 0.1 && s.autoMix?.status === 'analyzing')
      await send({ type: 'toggle' })
      await wait((s) => !s.playing)
      await w.waitForTimeout(250)
      await send({ type: 'toggle' })
    }
    const first = await wait((s) => s.time > 0.3 && s.autoMix && s.autoMix.status !== 'analyzing')
    assert.equal(first.current, first.queue[0].key)
    if (onlinePair) {
      assert.deepEqual(await app.evaluate(() => globalThis.mixReads), ['720', '721'])
      if (switchPreload) {
        assert.deepEqual(await app.evaluate(() => globalThis.mixProbes), ['721'])
        assert.equal(first.actualSource, undefined)
        assert.equal(first.tracks[ids[1]].source, 'QQ')
        const replay = JSON.parse(await send({ type: 'streamMetrics' })).replayBytes
        assert.equal(replay, first.prefs.memoryReplay ? Buffer.from(fixtures.wav['720'], 'base64').length : 0)
      }
      if (!first.prefs.memoryReplay) assert.equal(JSON.parse(await send({ type: 'streamMetrics' })).replayBytes, 0)
    }
    if (switchPreload) {
      await send({ type: 'settings', patch: { autoSwitch: false } })
      const blocked = await wait(s => s.autoMix?.status === 'preloadFailed')
      assert.equal(blocked.session, first.session)
      assert.equal(blocked.playing, true)
      assert.deepEqual(await app.evaluate(() => globalThis.mixProbes), ['721'])
      await send({ type: 'settings', patch: { autoSwitch: true } })
      const restored = await wait(s => s.autoMix?.status === 'ready')
      assert.equal(restored.session, first.session)
      assert.equal(restored.autoMix.plan.kind, first.autoMix.plan.kind)
      assert.deepEqual(await app.evaluate(() => globalThis.mixProbes), ['721', '721'])
    }
    console.log(output, first.autoMix.status, first.autoMix.plan?.kind, first.autoMix.trace)
    assert.ok(first.autoMix.trace?.top.length)
    const plan = first.autoMix.plan
    assert.ok(plan && ['beat', 'bars', 'beats'].includes(plan.kind))
    assert.ok(plan.rate > 1.015 && plan.rate < 1.04)
    const metrics = async () => JSON.parse(await send({ type: 'streamMetrics' }))
    const before = await metrics()
    if(process.argv.includes('--late-deck')){
      await w.evaluate(()=>{
        const play=HTMLMediaElement.prototype.play
        HTMLMediaElement.prototype.play=function(){
          HTMLMediaElement.prototype.play=play
          return new Promise(resolve=>setTimeout(resolve,210)).then(()=>play.call(this))
        }
      })
    }
    await send({ type: 'seek', session: first.session, time: plan.exit - 1 })
    const mid = await wait((s) => s.session !== first.session)
    console.log('handover', mid.time, mid.transitionFrom)
    assert.ok(mid.time > plan.seconds * 0.4 && mid.time < plan.seconds * 0.8)
    assert.equal(mid.current, mid.queue[1].key)
    assert.equal(mid.transitionFrom, first.session)
    assert.equal(mid.pcmSession, first.session)
    if (switchPreload) {
      assert.equal(mid.queue[1].id, ids[1])
      assert.equal(mid.tracks[ids[1]].source, 'QQ')
      assert.equal(mid.actualSource, 'KW')
      assert.equal(mid.actualRecording.artist, 'Test')
      assert.ok(mid.actualQuality)
    }
    const at = await wait((s) => s.time > 0)
    assert.ok(at.time > plan.seconds * 0.4 && at.time < plan.seconds * 0.8)
    const outlines = w.locator('.playback-mix-cue')
    if (beams) {
      assert.ok(plan.seconds >= 5, 'AutoMix beam fixture needs at least five seconds of overlap')
      const progress = await outlines.evaluateAll((nodes) => nodes.map((el) => {
        const clock = el.getAnimations()[0]
        return clock.currentTime / clock.effect.getComputedTiming().duration
      }))
      console.log('AutoMix outline progress at handover', progress)
      assert.equal(progress.length, 2)
      assert.equal(progress[0], progress[1])
      assert.ok(progress[0] > 0.4 && progress[0] < 0.8)
    } else assert.equal(await outlines.count(), 0)
    await wait((s) => s.time > plan.seconds + 1)
    assert.equal(await outlines.count(), 0)
    const frames =
      output === 'browser'
        ? await w.evaluate(() => window.framesAudio)
        : await app.evaluate(() => globalThis.blocks)
    const stats = await w.evaluate(() => window.stemStats)
    console.log('stem processors', stats)
    assert.equal(stats.failed, 0)
    assert.equal(stats.guard[0], true, 'missing mix peak protection')
    assert.equal(stats.created, stems ? 2 : 0)
    if (stems) assert.ok(stats.scheduled > 0)
    const both = frames.filter((f) => f[1] > 0.009 && f[2] > 0.009)
    console.log('PCM overlap', both.length, 'frames', 'duration', both.at(-1)?.[0] - both[0]?.[0])
    assert.ok(both.length > 25)
    assert.ok(both.at(-1)[0] - both[0][0] > plan.seconds * 0.55)
    const tail = frames.slice(-40)
    // A percussion transient can leak into both bins for a single frame.
    const rms = (i) => Math.sqrt(tail.reduce((n, f) => n + f[i] ** 2, 0) / tail.length)
    console.log('tail RMS', rms(1), rms(2))
    assert.ok(rms(2) > 0.01 && rms(1) < rms(2) * 0.1)
    assert.ok(tail.every((f) => f[2] > 0.002))
    assert.equal((await metrics()).outputOpenings, before.outputOpenings)
    await send({ type: 'settings', patch: { mixAlbum: true } })
    const album = await wait((s) => s.autoMix && s.autoMix.status !== 'analyzing')
    assert.equal(album.session, mid.session)
    assert.equal(album.autoMix.plan?.kind, 'gapless')
    await send({ type: 'seek', session: album.session, time: duration - 0.9 })
    const third = await wait((s) => s.current === s.queue[2].key && s.time > 0.15)
    assert.equal(third.transitionFrom, album.session)
    if (switchPreload) assert.equal(third.actualSource, undefined)
    await send({ type: 'settings', patch: { mixAlbum: false } })
    const last = await wait((s) => s.autoMix?.plan?.seconds > 0)
    await send({ type: 'seek', session: last.session, time: last.autoMix.plan.exit - 0.5 })
    await wait((s) => s.time > last.autoMix.plan.exit + 0.5)
    await send({ type: 'seek', session: last.session, time: 1 })
    await w.waitForTimeout(700)
    const recovered = await state()
    assert.equal(recovered.session, last.session)
    assert.equal(await w.evaluate(() => window.stemStats.guard.at(-1)), false, 'guard left on after seek')
    assert.ok(recovered.time > 1 && recovered.time < 3)
    await send({ type: 'settings', patch: { speed: 1.1, crossfadeSeconds: 2 } })
    await wait((s) => s.autoMix?.status === 'unsupported')
    await send({ type: 'seek', session: last.session, time: duration - 3 })
    const final = await wait((s) => s.current === s.queue[3].key && s.time > 0.2)
    assert.equal(final.transitionFrom, last.session)
    await send({ type: 'stop' })
    console.log('PASS AutoMix, album and seek cancellation', output)
  }
  else if (routing) await verifyRouting({ w, app, send, state, id: ids[0], output })
  else
    for (const transition of ['gapless', 'crossfade']) {
      await send({ type: 'settings', patch: { transition, crossfadeSeconds: 1 } })
      await w.evaluate(() => {
        window.ramps = []
        window.queueLoads = []
      })
      if (output === 'browser')
        await w.evaluate(() => {
          window.framesAudio = []
        })
      else
        await app.evaluate(() => {
          globalThis.blocks = []
        })
      await send({ type: 'play', ids, index: 0 })
      const metrics = async () => JSON.parse(await send({ type: 'streamMetrics' }))
      const first = await wait((s) => s.time > 0.35 && s.queue[0].key === s.current)
      assert.equal(first.nextKey, first.queue[1].key)
      assert.equal(first.next, ids[1])
      const before = await metrics()
      if (output !== 'browser') {
        assert.match(first.outputInfo, /WASAPI/)
        assert.ok(before.outputOpenings > 0)
      }
      for (let i = 1; i < 4; i++) {
        const s = await wait((s) => s.current === s.queue[i].key && s.time > (weak ? 2 : 1.1))
        assert.equal(s.transitionFrom, s.session - 1, 'preloaded decoder was not promoted, index ' + i)
        assert.equal(s.nextKey, s.queue[i + 1]?.key)
        assert.equal(s.next, ids[i + 1])
        assert.equal(s.pcmSession, first.session)
        assert.equal(s.outputInfo, first.outputInfo)
      }
      if (converted)
        assert.ok(
          await w.evaluate(
            () => window.queueLoads.filter((d) => d.type === 'pcm' && d.ready > 0).length >= 4
          )
        )
      assert.equal((await metrics()).outputOpenings, before.outputOpenings, 'native endpoint reopened')
      const frames =
        output === 'browser'
          ? await w.evaluate(() => window.framesAudio)
          : await app.evaluate(() => globalThis.blocks)
      if (output !== 'browser') assert.deepEqual([...new Set(frames.map((f) => f[5]))], [first.session])
      if (weak) {
        const alive = frames.map((f) => Math.max(...f.slice(1, 5)) > 0.001)
        const gaps = alive.slice(alive.indexOf(true), alive.lastIndexOf(true)).filter((v) => !v).length
        console.log('Total quiet blocks', gaps)
        assert.ok(gaps <= 3, 'unexpected quiet audio during playback')
      }
      const durations = await w.evaluate(() => {
        const durations = []
        for (let i = 0; i < window.ramps.length; i++) {
          const ramps = window.ramps.slice(i, i + 64)
          if (
            ramps.length === 64 &&
            ramps[63][0] === 1 &&
            ramps[0][1] === ramps[1][1] &&
            ramps[62][0] < 1e-6
          ) {
            durations.push(Math.round(((ramps[63][1] - ramps[0][1]) * 1000 * 32) / 31))
            i += 63
          }
        }
        return durations
      })
      console.log('scheduled ramps ms', durations)
      if (output !== 'browser') {
        const wall = frames.at(-1)[6] - frames[0][6]
        const span = (frames.at(-1)[0] - frames[0][0]) * 1000
        const intervals = frames.slice(1).map((f, i) => f[6] - frames[i][6])
        const maxGap = Math.max(...intervals)
        console.log(
          'native PCM span / elapsed ms',
          Math.round(span),
          Math.round(wall),
          'longest IPC gap ms',
          Math.round(maxGap),
          'at',
          frames[intervals.indexOf(maxGap)][0].toFixed(2)
        )
        assert.ok(Math.abs(span - wall) < 250, 'native audio clock drift')
      }
      if (transition === 'crossfade') {
        assert.equal(durations.length, 3)
        assert.ok(durations.every((ms) => ms >= 900 && ms <= 1001))
      }
      for (const i of [1, 2, 3]) {
        // One isolated AAC transient can be louder than an entire steady tone.
        // Use a high percentile of the recording for each tone's reference level.
        const steady = (n) => {
          const levels = frames.map((f) => f[n]).sort((a, b) => a - b)
          return levels[Math.floor(levels.length * 0.94)]
        }
        const l = steady(i),
          r = steady(i + 1)
        assert.ok(l > 0.003 && r > 0.003, 'missing tone ' + [l, r])
        // AAC transients can excite an unrelated bin in a single 512-sample
        // block. Measure sustained tone edges, preserving the actual start and
        // end indices. The quiet-block check above still inspects every block.
        const edge = (n, level, step) => (_, j) =>
          [0, 1, 2].every((offset) => frames[j + step * offset]?.[n] > level * 0.15)
        const a = frames.findLastIndex(edge(i, l, -1))
        const b = frames.findIndex(edge(i + 1, r, 1))
        assert.ok(a >= 0 && b >= 0, 'no sustained tone ' + i)
        const raw =
          frames.findLastIndex((t) => t[i] > l * 0.15) - frames.findIndex((t) => t[i + 1] > r * 0.15)
        if (raw !== a - b)
          console.log('isolated spectral crossings outside sustained boundaries (blocks)', raw - (a - b))
        const silent = frames
          .slice(Math.min(a, b) - 10, Math.max(a, b) + 10)
          .filter((t) => t[i] < l * 0.02 && t[i + 1] < r * 0.02).length
        const delta = Math.round((frames[b][0] - frames[a][0]) * 1000)
        console.log(
          output,
          first.outputInfo,
          converted
            ? 'PCM→PCM'
            : kind === 'hls'
              ? 'HLS→HLS'
              : segmented
                ? ['', 'WAV→HLS', 'HLS→HLS', 'HLS→WAV'][i]
                : 'WAV→WAV',
          transition,
          { delta, silent }
        )
        assert.ok(silent <= 1, 'silent blocks ' + silent)
        assert.ok(transition === 'gapless' ? Math.abs(delta) < 70 : delta < -640 && delta > -1100)
      }
      if (weak) {
        const stats = await app.evaluate(() => [globalThis.failures, globalThis.segments])
        console.log('Injected 503 / fragment requests', stats)
        assert.equal(stats[0], transition === 'gapless' ? 2 : 4)
      }
      await send({ type: 'stop' })
      await w.waitForTimeout(250)
    }
} finally {
  origin?.close()
  await app.close()
  releaseOutput()
  profile.remove()
}

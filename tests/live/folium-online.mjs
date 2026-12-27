// Opt in with node tests/live/folium-online.mjs [KW NC ...]. Native
// non-musical recordings only. Never redirect media or borrow a login.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { nativeSample } from '../helpers/native-samples.mjs'

const picker = 'mod:lyrics-motion-picker:picker'
const custom = 'mod:lyrics-motion-custom:custom'
const sounds = ['KW', 'NC', 'KG', 'QQ', 'MG', 'XM', 'QI', 'FS', 'QS', 'LZ', 'ME']
const videos = ['BI', 'FA', 'HK', 'YY']
const clicks = {
  NC: ['1924192590', '120 BPM Metronome (4/4)', '4/4 Metronome 120-149 BPM'],
  KW: ['477072779', '120 BPM Metronome', 'Moderate Metronome'],
  KG: ['798501504', '120 Bpm - Metronome', 'Metronome Collection'],
  QQ: ['003roREI2mTBtv', '120 BPM Metronome', 'Moderate Metronome']
}
const pulse = (name) => name.endsWith('-120')
const catalogue = ['DB', 'DT', 'HF', 'GG']
async function checkCatalogue(ctx, source) {
  const before = await ctx.read()
  const result = await ctx.page.evaluate(async (source) => {
    if (source === 'DB' || source === 'DT') {
      const data = await window.light.discover('newAlbum', '', 1, source)
      return { items: data.items.length, songs: data.songs.length }
    }
    // Forum rows are metadata, not proof of an approved test recording.
    // Don't follow an arbitrary post or use music as a calibration signal.
    let rows = 0
    try {
      for (const term of ['正弦波', '节拍器']) rows += (await window.light.search(term, source, 1)).length
      return { rows, blocked: 'no verified non-musical sample' }
    } catch (error) {
      if (source === 'HF' && /search-hfMaintenance\b/.test(String(error)))
        return { blocked: 'hfMaintenance' }
      throw error
    }
  }, source)
  const after = await ctx.read()
  assert.equal(after.current, before.current)
  assert.equal(after.session, before.session)
  assert.equal(after.prefs.style, before.prefs.style)
  assert.deepEqual((await ctx.status()).requests, [])
  if (!result.blocked) {
    assert.ok(result.items > 0)
    assert.equal(result.songs, 0)
  }
  return result
}

const sources = [...sounds, ...Object.keys(clicks).map((s) => s + '-120'), ...videos, ...catalogue, 'QUEUE']
const selected = process.argv.slice(2)
const cases = selected.length ? selected : sources
assert.ok(cases.every((name) => sources.includes(name)))
const blocked = []
const failed = []
const passed = []
const prefs = {
  language: 'zh',
  languageSystem: false,
  autoCheckUpdates: false,
  autoResume: false,
  suggest: false,
  hotSearch: false,
  onlineLyrics: false,
  crossLyrics: 'off',
  downloadLyrics: false,
  embedLyrics: false,
  autoDetectChorus: false,
  autoSwitch: false,
  downloadSwitch: false,
  javaResolvers: false,
  skipFailed: false,
  preload: false,
  diskCache: false,
  memoryReplay: false,
  connectionRetries: 0,
  mode: 100,
  transition: 'normal',
  fade: 0,
  fadeStop: false,
  volume: 0.03,
  output: 'browser',
  playQuality: 128000,
  preferLossless: false,
  autoUpgrade: false,
  downloadAfter: 'none',
  mvQuality: 1080,
  followSystemMotion: false,
  followOS: false,
  foliaAutoHide: false,
  style: custom
}
const reason = (error) =>
  String(error.message)
    .split('\n')[0]
    .replace(/(?:https?|file|light):\S+|[A-Z]:[\\/].*/gi, '[redacted]')
    .slice(0, 115)
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
async function until(fn, label, timeout = 15000) {
  const start = Date.now()
  do {
    const result = await fn()
    if (result) return result
    await wait(75)
  } while (Date.now() - start < timeout)
  throw Error(label)
}
const options = {
  detect: true,
  online: true,
  respectManual: true,
  restore: true,
  threshold: 0.45,
  seconds: 20,
  limit: 32,
  fallback: picker
}
const director = {
  strategy: 'fixed',
  pins: [],
  memory: [],
  corrections: [],
  rules: [
    { min: 30, max: 118, mode: picker },
    { min: 118, max: 123, mode: custom },
    { min: 123, max: 361, mode: picker }
  ],
  detection: options
}
const current = (s) => s.queue.find((item) => item.key === s.current)?.id

async function find(page, name, app) {
  try {
    return await lookup(page, name, app)
  } catch (error) {
    if (!/\b(?:catalog|search)-network\b/.test(String(error))) throw error
    console.log('RETRY', name, 'catalogue network error')
    await wait(1000)
    return lookup(page, name, app)
  }
}

async function lookup(page, name, app) {
  const source = name.split('-')[0]
  if (pulse(name)) {
    const [id, title, album] = clicks[source]
    const track = await page.evaluate(
      async ({ source, id }) => {
        const list =
          source === 'QQ'
            ? (await window.light.discover('albumId', '0009X9bw1QZqFy', 1, source)).songs
            : await window.light.search('120 BPM Metronome', source, 1)
        return list.find((t) => t.resourceId === id && t.source === source && !t.video && !t.restricted)
      },
      { source, id }
    )
    assert.ok(
      track && track.title === title && track.album === album && Math.abs(track.duration - 600) <= 1,
      'metronome identity'
    )
    return track
  }
  const sample = nativeSample(source)
  const info = await sample.permission('play')
  await sample.observeOfficial(app)
  return sample.find(page, info, { albumPage: source === 'QQ' ? 2 : 0 })
}

// Observe actual media and the lyric clock. No network or decoder responses
// are replaced. Only the test file picker supplies a timestamped local LRC.
async function launch(profile) {
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(12000)
    await page.locator('main').waitFor()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.name))
    page.on('console', (m) => {
      if (/stage recreated|stage renderer failed|runtime initialization failed/.test(m.text()))
        errors.push('stage')
    })
    await page.context().addInitScript(() => {
      // A changing frame can still show the previous line. Observe only
      // the four test markers on the two motion canvases on each redraw.
      const pen = CanvasRenderingContext2D.prototype
      const clear = pen.clearRect
      pen.clearRect = function (...args) {
        if (this.canvas.dataset?.motion) this.canvas.marker = ''
        return clear.apply(this, args)
      }
      for (const method of ['fillText', 'strokeText']) {
        const draw = pen[method]
        pen[method] = function (...args) {
          if (this.canvas.dataset?.motion && /^[ABCD]+$/.test(args[0])) this.canvas.marker += args[0]
          return draw.apply(this, args)
        }
      }
      window.addEventListener('message', (event) => {
        if (event.source !== parent || event.data !== 'lightmusic-stage') return
        event.ports[0].addEventListener('message', ({ data }) => {
          if (typeof data.time === 'number') window.stageClock = data.time
          if (data.paused && data.bins?.some(value => value > 0)) window.pausedPower = true
        })
      })
    })
    await page.evaluate(() => {
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function (...args) {
        if (this instanceof HTMLAudioElement || this instanceof HTMLVideoElement)
          window.observedMedia = this
        return play.apply(this, args)
      }
      // The player's peak is the index of the dominant frequency in Hz.
      // Read actual PCM amplitudes too, including low-frequency ambience.
      const bins = AnalyserNode.prototype.getByteFrequencyData
      AnalyserNode.prototype.getByteFrequencyData = function (...args) {
        if (this.fftSize === 1024) window.observedAnalyser = this
        return bins.apply(this, args)
      }
      window.probes = []
      const fetch = window.fetch.bind(window)
      window.fetch = async (...args) => {
        const response = await fetch(...args)
        if (
          typeof args[0] === 'string' &&
          args[0].startsWith('light://media/') &&
          args[0].includes('&tempo=')
        )
          window.probes.push(response.status)
        return response
      }
    })
    const read = () => page.evaluate(() => window.light.initial())
    const send = async (cmd) => {
      const message = await page.evaluate((c) => window.light.send(c), cmd)
      if (message)
        throw Error(
          'command ' +
            cmd.type +
            ' rejected ' +
            String(message)
              .replace(/[^\u4e00-\u9fff，。]/gu, '')
              .slice(0, 48)
        )
    }
    const patch = (value) => send({ type: 'settings', patch: value })
    const setDirector = async (changes, pool) => {
      const display = (await read()).prefs.foliaDisplay
      await patch({
        foliaRandom: true,
        foliaDisplay: {
          ...display,
          pool: pool ?? display.pool,
          director: { ...director, ...display.director, ...changes }
        }
      })
    }
    const status = async () =>
      page.evaluate(async () => {
        const s = await window.light.initial()
        const data = document.querySelector('#audio-system')?.dataset
        const el = window.observedMedia
        const values = new Float32Array(1024)
        window.observedAnalyser?.getFloatTimeDomainData(values)
        const amplitude = Math.max(Math.max(...values), -Math.min(...values))
        return {
          id: s.queue.find((item) => item.key === s.current)?.id,
          playing: s.playing,
          error: !!s.error,
          source: s.actualSource,
          clock: Number(data?.clock),
          amplitude,
          time: s.time,
          session: s.session,
          provider: s.mePlayback,
          style: s.prefs.style,
          lines: s.lines.length,
          tempo: s.styleTempo,
          duration: s.duration,
          media: el && [el.readyState, el.currentTime, el.duration, el.paused],
          video: document.querySelector('video')?.getVideoPlaybackQuality().totalVideoFrames,
          requests: window.probes.slice()
        }
      })
    const init = await read()
    for (const k of ['autoSwitch', 'preload', 'javaResolvers', 'diskCache', 'memoryReplay'])
      assert.equal(init.prefs[k], false)
    assert.equal(init.prefs.output, 'browser')
    return { app, page, read, send, patch, setDirector, status, errors }
  } catch (e) {
    await app.close()
    throw e
  }
}

async function signal(ctx, track) {
  const { status, app } = ctx
  let previous = 0,
    ticks = 0,
    amplitude = 0
  return until(
    async () => {
      const p = await status()
      if (p.error)
        throw Error(
          'player error ' +
            String((await ctx.read()).error)
              .replace(/[^\u4e00-\u9fff，。]/gu, '')
              .slice(0, 48)
        )
      assert.equal(p.id, track.id, 'queue identity')
      assert.ok(!p.source || p.source === track.source, 'unexpected fallback')
      if (!p.playing) return
      const clock = p.clock
      if (clock > previous) ticks++
      previous = clock
      if (ticks > 1) amplitude = Math.max(amplitude, p.amplitude)
      if (track.source === 'ME' && p.provider) {
        const official = await app.evaluate(() => globalThis.officialSignal)
        if (p.provider === 'ready' && official.started && official.ticks > 2 && ticks > 2)
          return { ...p, official: true }
        return
      }
      if (ticks > 2 && clock > 0.24 && amplitude > 1e-6 && (!track.video || p.video > 0))
        return { ...p, amplitude }
    },
    'no decoded signal',
    30000
  )
}

function markers(duration) {
  return [0, 0.25, 0.44, 0.65]
    .map((part, i) => {
      const at = part * duration
      return (
        '[' +
        String(Math.floor(at / 60)).padStart(2, '0') +
        ':' +
        (at % 60).toFixed(2).padStart(5, '0') +
        ']' +
        'ABCD'[i].repeat(4)
      )
    })
    .join('\n')
}
async function loadLyric(ctx, profile) {
  const file = join(profile, 'test.lrc')
  writeFileSync(file, markers((await ctx.status()).duration))
  await ctx.app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, file)
  await ctx.send({ type: 'openLyrics' })
  await until(async () => (await ctx.read()).lines.length >= 4, 'manual lyric')
  if (!(await ctx.page.locator('main > iframe.folia').count()))
    await ctx.page.getByRole('button', { name: '打开播放页', exact: true }).first().click()
}

async function drag(ctx, session, mode, fraction, marker) {
  const { page, status } = ctx
  const frame = page.frameLocator('main > iframe.folia')
  const canvas = frame.locator('canvas[data-motion="' + mode.split(':')[2] + '"]')
  await canvas.waitFor()
  const bar = await page.locator('.progress input[type=range]:visible').first().boundingBox()
  assert.ok(bar && bar.width > 20, 'visible seek bar')
  const y = bar.y + bar.height / 2
  await page.mouse.move(bar.x + bar.width * 0.4, y)
  await page.mouse.down()
  await page.mouse.move(bar.x + bar.width * fraction, y, { steps: 5 })
  await page.mouse.up()
  const target = await until(async () => {
    const p = await status()
    assert.equal(p.session, session, 'seek changed session')
    assert.equal(p.style, mode, 'seek changed style')
    const duration = p.duration || p.media?.[2]
    if (duration && Math.abs(p.clock / duration - fraction) < 0.055) return p.clock
  }, 'audio clock after drag')
  const shot = await until(
    async () =>
      canvas.evaluate(
        (c, [t, marker]) => {
          if (Math.abs(window.stageClock - t) > 0.2 || !Number.isFinite(window.stageClock)) return
          if (window.pausedPower) throw Error('stale spectrum on paused motion canvas')
          if (!c.marker?.includes(marker)) return
          const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
          let sum = 0,
            ink = 0
          for (let i = 3; i < data.length; i += 32)
            if (data[i] > 90) {
              ink++
              sum = (Math.imul(sum, 31) + i + data[i - 3]) >>> 0
            }
          return ink > 20 && { sum, ink }
        },
        [target, marker]
      ),
    'stage clock, ink and line ' + marker
  )
  return { time: +target.toFixed(2), ...shot }
}

async function check(name) {
  using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-online-motion-'))
  writeFileSync(
    join(profile.path, 'library.json'),
    JSON.stringify({
      version: 1,
      data: {},
      lists: [],
      queue: [],
      prefs
    })
  )
  let ctx = await launch(profile.path)
  let step = 'permission'
  const evidence = {}
  try {
    const { app, page, read, send, setDirector, patch, status } = ctx
    if (catalogue.includes(name)) return await checkCatalogue(ctx, name)
    const t = await find(page, name, app)
    step = 'configure'
    await setDirector(director, [custom])
    step = 'play'
    if (name === 'YY') {
      const before = await read()
      const error = await page.evaluate((id) => window.light.send({ type: 'play', ids: [id] }), t.id)
      if (error) {
        assert.ok(
          ['来源证书验证失败，连接已停止', '音悦台视频地址已失效，原播放状态已保留'].includes(error)
        )
        const after = await read()
        assert.equal(after.current, before.current)
        assert.equal(after.playing, before.playing)
        assert.equal(after.session, before.session)
        assert.equal(after.prefs.style, before.prefs.style)
        assert.deepEqual(after.prefs.foliaDisplay.director, before.prefs.foliaDisplay.director)
        assert.deepEqual((await status()).requests, [])
        return { blocked: error }
      }
    } else await send({ type: 'play', ids: [t.id] })
    const p = await signal(ctx, t)
    evidence.duration = p.duration || t.duration
    evidence.amplitude = +p.amplitude.toPrecision(3)
    evidence.clock = +p.clock.toFixed(3)
    if (p.official) evidence.official = true
    if (t.video) {
      assert.equal(p.style, custom)
      assert.equal(p.tempo, undefined)
      assert.equal(await page.locator('main > iframe.folia').count(), 0)
      evidence.videoFrames = p.video
      await send({ type: 'closeVideo' })
      return evidence
    }
    await send({ type: 'toggle' })
    assert.equal((await read()).playing, false)
    assert.equal(p.style, custom)
    assert.deepEqual((await read()).prefs.foliaDisplay.director.memory, [[t.id, custom]])
    step = 'lyrics'
    await loadLyric(ctx, profile.path)
    step = 'drag custom'
    const a = await drag(ctx, p.session, custom, 0.72, 'D')
    const b = await drag(ctx, p.session, custom, 0.15, 'A')
    assert.notEqual(a.sum, b.sum)
    step = 'drag picker'
    await patch({ style: picker })
    const c = await drag(ctx, p.session, picker, 0.6, 'C')
    assert.notEqual(c.sum, b.sum)
    evidence.seeks = [a.time, b.time, c.time]
    step = 'resume'
    await send({ type: 'toggle' })
    const resumed = await until(async () => {
      const r = await status()
      assert.equal(r.session, p.session)
      if (r.error) throw Error('resume failed')
      if (!r.playing || r.clock < c.time + 0.12) return
      if (p.official) {
        const o = await app.evaluate(() => globalThis.officialSignal)
        return o.position > c.time && o.position <= r.clock + 0.5 && r
      }
      return (
        r.amplitude > 1e-6 &&
        !r.media?.[3] &&
        r.media?.[1] > c.time &&
        Math.abs(r.media[1] - r.clock) < 0.5 &&
        r
      )
    }, 'resume from seek')
    assert.ok(resumed.clock < c.time + 2, 'resume jumped forward')
    await send({ type: 'toggle' })
    evidence.resumed = +resumed.clock.toFixed(2)
    step = 'director'
    await setDirector({ strategy: 'bpm' }, [custom, picker])
    const tempo = await until(
      async () => {
        const d = (await status()).tempo
        return d && d.session === p.session && !d.job && d
      },
      'tempo result',
      35000
    )
    const { requests } = await status()
    evidence.tempo = tempo.source
    evidence.bpm = tempo.bpm
    evidence.requests = requests
    if (pulse(name)) {
      assert.equal(tempo.source, 'estimate', 'no beat estimate')
      assert.ok(Math.abs(tempo.bpm - 120) <= 2, 'wrong tempo')
    }
    if (p.official) {
      assert.equal(tempo.source, 'offline')
      assert.deepEqual(requests, [])
    } else if (!['tag', 'analysis'].includes(tempo.source)) {
      assert.ok(['estimate', 'low', 'noBeat'].includes(tempo.source), 'analysis failed')
      assert.equal(requests.length, 1, 'duplicate probe')
      assert.ok([200, 206].includes(requests[0]), 'no authorized read')
    }
    assert.equal(
      (await status()).style,
      tempo.bpm >= 118 && tempo.bpm < 123 && tempo.source !== 'low' ? custom : picker
    )
    step = 'correct'
    await setDirector({ corrections: [[t.id, 120]] })
    await until(async () => (await status()).style === custom, 'corrected style')
    step = 'pin'
    await page.locator('.folia-pin').click()
    await page.locator('.folia-pin[aria-pressed=true]').waitFor()
    const saved = (await read()).prefs.foliaDisplay.director
    assert.deepEqual(saved.pins, [[t.id, custom]])
    const before = await status()
    assert.deepEqual(ctx.errors, [])
    step = 'restart'
    await app.close()
    ctx = await launch(profile.path)
    const restored = await ctx.read()
    assert.deepEqual(restored.prefs.foliaDisplay.director, saved)
    assert.equal(restored.prefs.style, custom)
    assert.equal(current(restored), t.id)
    assert.equal(restored.playing, false)
    assert.ok(Math.abs(before.time - restored.time) < 0.2, 'lost position on restart')
    evidence.restore = true
    evidence.position = [+before.time.toFixed(2), +restored.time.toFixed(2)]
    return evidence
  } catch (e) {
    const p = await ctx.status().catch(() => null)
    if (p) delete p.id
    console.log('CHECK', name, step, reason(e), JSON.stringify({ evidence, p }))
    throw Error(step)
  } finally {
    await ctx.app.close().catch(() => {})
  }
}
// Cross providers in one real queue. Keep fixed assignments and the
// per-player shuffle bag separate from the persisted BPM cache.
async function checkQueue() {
  using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-online-queue-'))
  writeFileSync(
    join(profile.path, 'library.json'),
    JSON.stringify({
      version: 1,
      data: {},
      lists: [],
      queue: [],
      prefs
    })
  )
  let ctx = await launch(profile.path)
  let step = 'discover'
  try {
    const pool = [custom, picker, 'classic', 'sonnet']
    const entries = []
    const order = [...sounds, 'NC-120']
    for (const name of order) {
      step = 'find ' + name
      entries.push(await find(ctx.page, name, ctx.app))
    }
    await ctx.setDirector({ ...director, strategy: 'bag' }, pool)
    let last = 0
    const draws = []
    for (const [i, t] of entries.entries()) {
      step = 'next ' + order[i]
      await ctx.send(i ? { type: 'next' } : { type: 'play', ids: entries.map((track) => track.id) })
      const p = await signal(ctx, t)
      assert.ok(p.session > last)
      assert.notEqual(p.style, draws.at(-1))
      assert.equal(p.tempo, undefined)
      last = p.session
      draws.push(p.style)
      if (draws.length % pool.length === 0)
        assert.deepEqual(draws.slice(-pool.length).sort(), [...pool].sort())
      console.log('DRAW', order[i], p.session, p.style)
    }
    assert.deepEqual((await ctx.status()).requests, [])
    assert.deepEqual(ctx.errors, [])
    const metronome = entries.at(-1)
    step = 'restart bag'
    await ctx.send({ type: 'toggle' })
    await ctx.app.close()
    ctx = await launch(profile.path)
    const { app, send, setDirector, status, read } = ctx
    await nativeSample('ME').observeOfficial(app)
    const bag = await read()
    assert.equal(bag.prefs.foliaDisplay.director.strategy, 'bag')
    assert.deepEqual(bag.prefs.foliaDisplay.pool, pool)
    assert.equal(bag.prefs.style, draws.at(-1))
    assert.equal(current(bag), metronome.id)
    await send({ type: 'toggle' })
    const initial = await signal(ctx, metronome)
    assert.equal(initial.style, draws.at(-1))
    step = 'no online consent'
    await setDirector({ strategy: 'bpm', detection: { ...options, online: false } })
    await until(async () => (await status()).tempo?.source === 'offline', 'uncached')
    assert.equal((await status()).style, picker)
    step = 'cancel in-flight read'
    await setDirector({ detection: options })
    assert.ok((await status()).tempo?.job, 'probe not started')
    await send({ type: 'previous' })
    const prior = entries.at(-2)
    const official = await signal(ctx, prior)
    assert.ok(official.session > initial.session)
    assert.equal(official.style, picker)
    await until(async () => {
      const p = await status()
      return p.tempo?.session === official.session && p.tempo.source === 'offline'
    }, 'provider-only audio')
    await send({ type: 'next' })
    step = 'metronome after return'
    const active = await signal(ctx, metronome)
    await until(
      async () => {
        const p = await status()
        assert.equal(p.session, active.session)
        return (
          p.tempo?.session === p.session &&
          p.tempo.source === 'estimate' &&
          Math.abs(p.tempo.bpm - 120) <= 2 &&
          p.style === custom
        )
      },
      'fresh estimate',
      35000
    )
    await send({ type: 'toggle' })
    const snapshot = await read()
    assert.deepEqual(
      snapshot.prefs.foliaDisplay.director.estimates.map((x) => x[0]),
      [metronome.id]
    )
    assert.deepEqual(ctx.errors, [])
    step = 'restart cache'
    await app.close()
    ctx = await launch(profile.path)
    await nativeSample('ME').observeOfficial(ctx.app)
    const restored = await ctx.read()
    assert.equal(current(restored), metronome.id)
    assert.equal(restored.styleTempo?.source, 'cache')
    assert.equal(restored.prefs.style, custom)
    assert.deepEqual(
      restored.queue.map((q) => q.id),
      entries.map((t) => t.id)
    )
    await ctx.send({ type: 'toggle' })
    await signal(ctx, metronome)
    assert.deepEqual((await ctx.status()).requests, [])
    step = 'manual before switch'
    await ctx.patch({ style: picker })
    assert.equal((await ctx.status()).tempo.held, true)
    await ctx.setDirector({ strategy: 'fixed' }, [custom, picker])
    step = 'change track with motion open'
    await ctx.send({ type: 'toggle' })
    await loadLyric(ctx, profile.path)
    await drag(ctx, restored.session, picker, 0.72, 'D')
    await ctx.send({ type: 'previous' })
    const selected = await signal(ctx, prior)
    await ctx.send({ type: 'toggle' })
    assert.equal(
      (await ctx.read()).lines.some((line) => line.text === 'DDDD'),
      false
    )
    await loadLyric(ctx, profile.path)
    await drag(ctx, selected.session, selected.style, 0.15, 'A')
    await ctx.send({ type: 'next' })
    await signal(ctx, metronome)
    await ctx.send({ type: 'previous' })
    assert.equal((await signal(ctx, prior)).style, selected.style)
    assert.deepEqual(ctx.errors, [])
    return { rounds: draws.length / pool.length, cache: true, remembered: true }
  } catch (e) {
    const p = await ctx.status().catch(() => null)
    if (p) delete p.id
    console.log('QUEUE', step, reason(e), JSON.stringify(p))
    throw Error(step)
  } finally {
    await ctx.app.close().catch(() => {})
  }
}

for (const name of cases) {
  try {
    const evidence = name === 'QUEUE' ? await checkQueue() : await check(name)
    if (evidence.blocked) {
      blocked.push(name)
      console.log('BLOCKED', name, JSON.stringify(evidence))
    } else {
      passed.push(name)
      console.log('PASS', name, JSON.stringify(evidence))
    }
  } catch (e) {
    failed.push([name, reason(e)])
  }
}
console.log('RESULT', JSON.stringify({ passed, blocked, failed }))
assert.equal(failed.length, 0, 'live cases failed')

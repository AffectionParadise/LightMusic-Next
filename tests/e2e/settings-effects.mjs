import assert from 'node:assert/strict'
import { join } from 'node:path'
import { writeFileSync, mkdirSync, readFileSync, existsSync, readdirSync } from 'node:fs'
import { guideWave } from '../helpers/guide-wave.mjs'

export async function checkEffects(name, api) {
  const run = {
    windows,
    pulse,
    downloads,
    placement,
    network,
    videoQuality,
    scenes,
    wall,
    curves,
    cache,
    imports,
    spectrum,
    audio,
    navigation,
    lyrics
  }[name]
  assert.equal(typeof run, 'function', name)
  await run(api)
}

async function spectrum({ w, id, set, send, waitFor, el }) {
  await set({
    reduce: false,
    followSystemMotion: false,
    powerSave: false,
    spectrum: true,
    spectrumType: 'ground',
    spectrumStep: 6,
    spectrumFps: 60,
    spectrumMax: 12000,
    spectrumColor: 'theme',
    spectrumGradient: false,
    spectrumPeak: false
  })
  await send({ type: 'play', ids: [id] })
  await waitFor((s) => s.playing && s.time > 0.1, 'audio start')
  await el('.open-cover').first().click()
  await el('.bars').first().waitFor()
  // Provide known bins, leaving the clock analyser and the actual renderer intact.
  await w.evaluate(() => {
    const canvas = document.querySelector('.bars'),
      ctx = canvas.getContext('2d')
    const path = Path2D.prototype,
      rect = path.roundRect,
      fill = ctx.fill,
      stroke = ctx.stroke,
      clear = ctx.clearRect
    const read = AnalyserNode.prototype.getByteFrequencyData
    const paths = new WeakMap()
    const probe = (window.bands = {
      signal: 'flat',
      frames: [],
      reset() {
        path.roundRect = rect
        AnalyserNode.prototype.getByteFrequencyData = read
        for (const k of ['fill', 'stroke', 'clearRect']) delete ctx[k]
        delete window.bands
      }
    })
    AnalyserNode.prototype.getByteFrequencyData = function (bins) {
      if (this.maxDecibels !== -16) return read.call(this, bins)
      bins.fill(probe.signal === 'flat' ? 255 : 0)
      if (probe.signal === 'treble')
        bins.fill(
          255,
          Math.floor((7600 * this.fftSize) / this.context.sampleRate),
          Math.ceil((8100 * this.fftSize) / this.context.sampleRate)
        )
    }
    path.roundRect = function (...args) {
      const row = paths.get(this) || { count: 0, max: 0 }
      row.count++
      row.max = Math.max(row.max, args[3])
      paths.set(this, row)
      return rect.apply(this, args)
    }
    let frame
    ctx.clearRect = function (...args) {
      frame = {
        count: 0,
        max: 0,
        peak: false,
        signal: probe.signal,
        at: performance.now(),
        width: canvas.clientWidth,
        height: canvas.clientHeight
      }
      probe.frames.push(frame)
      if (probe.frames.length > 200) probe.frames.shift()
      return clear.apply(this, args)
    }
    ctx.fill = function (p, ...args) {
      Object.assign(frame, paths.get(p), { gradient: this.fillStyle instanceof CanvasGradient })
      return fill.call(this, p, ...args)
    }
    ctx.stroke = function (...args) {
      if (Math.abs(this.lineWidth - 1.35) < 0.001) frame.peak = true
      return stroke.apply(this, args)
    }
  })
  try {
    const check = async (step, gradient, peak) => {
      await set({ spectrumStep: step, spectrumGradient: gradient, spectrumPeak: peak })
      await w.waitForFunction(
        ([step, gradient, peak]) => {
          const f = window.bands.frames.at(-1)
          return (
            f &&
            f.count === Math.min(180, Math.floor(f.width / step)) &&
            f.gradient === gradient &&
            f.peak === peak &&
            f.max > 0.98 * (f.height - 5)
          )
        },
        [step, gradient, peak]
      )
    }
    await check(6, false, false)
    await check(12, true, true)
    await check(4, false, false)
    const measure = async (response) => {
      await set({ spectrumResponse: response })
      await w.evaluate(() => (window.bands.signal = 'flat'))
      await w.waitForFunction(() =>
        window.bands.frames.slice(-6).every((f) => f.signal === 'flat' && f.max > 0.999 * (f.height - 5))
      )
      await w.evaluate(() => (window.bands.signal = 'off'))
      await w.waitForFunction(() => window.bands.frames.at(-1)?.signal === 'off')
      return w.evaluate(() => {
        const rows = window.bands.frames,
          index = rows.findLastIndex((f) => f.signal === 'flat')
        const [a, b] = rows.slice(index, index + 2)
        return [a.max, b.max, Math.min(100, b.at - a.at)]
      })
    }
    const speeds = []
    for (const response of ['smooth', 'balanced', 'fast']) {
      const [a, b, dt] = await measure(response)
      assert.ok(a > b && b > 0 && dt > 0, response)
      speeds.push((-Math.log(b / a) * 145) / dt)
    }
    assert.ok(speeds[2] > speeds[1] && speeds[1] > speeds[0], speeds.join('/'))
    await w.evaluate(() => (window.bands.signal = 'treble'))
    await w.waitForFunction(() => window.bands.frames.at(-1).max > 4)
    await set({ spectrumMax: 4000 })
    await w.waitForFunction(() => window.bands.frames.slice(-6).every((f) => f.count === 0))
    await set({ spectrumMax: 12000 })
    await w.waitForFunction(() => window.bands.frames.at(-1).max > 4)
    console.log('PASS band count, fill, peak path, treble cutoff and normalized decay', speeds)
  } finally {
    await w.evaluate(() => window.bands.reset())
  }
}

async function audio(api) {
  const { set, read, send, id, restart, waitFor } = api
  // The context is created before the first state notification.
  const captureRate = async () => {
    await api.w.evaluate(() => {
      const fn = AnalyserNode.prototype.getByteFrequencyData
      AnalyserNode.prototype.getByteFrequencyData = function (...args) {
        window.measuredRate = this.context.sampleRate
        AnalyserNode.prototype.getByteFrequencyData = fn
        return fn.apply(this, args)
      }
    })
    await send({ type: 'play', ids: [id] })
    await api.w.waitForFunction(() => window.measuredRate)
    return api.w.evaluate(() => window.measuredRate)
  }
  const original = await captureRate()
  const rate = original === 44100 ? 48000 : 44100
  await set({
    autoRate: false,
    rate,
    autoResume: false,
    fade: 3500,
    smoothPause: true,
    pauseFadeMs: 450,
    resumeFadeMs: 370,
    fir: true,
    taps: [1, ...Array(256).fill(0)],
    firLatency: 0
  })
  await api.w.waitForFunction((rate) => +localStorage.getItem('rate') === rate, rate)
  await restart()
  const { w } = api
  await w.evaluate(() => {
    const probe = (window.probe = { targets: [], ramps: [], samples: [] })
    const ramp = AudioParam.prototype.linearRampToValueAtTime,
      target = AudioParam.prototype.setTargetAtTime
    AudioParam.prototype.linearRampToValueAtTime = function (value, end) {
      probe.ramps.push([value, end])
      return ramp.call(this, value, end)
    }
    AudioParam.prototype.setTargetAtTime = function (value, at, tau) {
      // The fade reads the clock twice, first for the intro, then for the outro.
      if (tau === 0.015 && value > 0 && value < 1) probe.targets.push([value, probe.intro])
      return target.call(this, value, at, tau)
    }
    const descriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
      ...descriptor,
      get() {
        const t = descriptor.get.call(this)
        if (this.duration === 130) {
          probe.intro = probe.raw
          probe.raw = t
        }
        return t
      }
    })
    const el = document.querySelector('#audio-system')
    const observer = new MutationObserver(() => {
      if (probe.raw) probe.samples.push(probe.raw - Number(el.dataset.clock))
    })
    observer.observe(el, { attributes: true, attributeFilter: ['data-clock'] })
    probe.cleanup = () => {
      observer.disconnect()
      Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', descriptor)
      AudioParam.prototype.linearRampToValueAtTime = ramp
      AudioParam.prototype.setTargetAtTime = target
      delete window.probe
    }
  })
  try {
    assert.equal(await captureRate(), rate)
    // Several ticks may report the same media time while the decoder starts.
    await w.waitForFunction(() => new Set(window.probe.targets.map(([, time]) => time)).size >= 5)
    const targets = await w.evaluate(() => window.probe.targets)
    assert.equal((await read()).prefs.fade, 3500)
    assert.ok(targets.at(-1)[0] > targets[0][0])
    for (const [gain, time] of targets) assert.ok(Math.abs(gain * 3.5 - time) < 0.001)
    await send({ type: 'toggle' })
    await w.waitForFunction(() => window.probe.ramps.some(([value]) => value === 0))
    await w.waitForTimeout(500)
    await w.evaluate(() => {
      window.probe.ramps = []
    })
    await send({ type: 'toggle' })
    await w.waitForFunction(() => window.probe.ramps.some(([value]) => value === 1))
    const lag = async (firLatency) => {
      await set({ firLatency })
      await w.evaluate(() => {
        window.probe.samples = []
      })
      await w.waitForFunction(() => window.probe.samples.length >= 12)
      return w.evaluate(() => window.probe.samples.slice(-9).sort((a, b) => a - b)[4])
    }
    const before = await lag(0),
      after = await lag(256)
    console.log('clock lags', before, after, 'expected delta', 256 / rate)
    assert.ok(Math.abs(after - before - 256 / rate) < 0.0001)
    await set({ smoothPause: false, fade: 0, autoRate: true })
    await w.waitForFunction(() => localStorage.getItem('rate') === '0')
    await w.evaluate(() => {
      window.probe.ramps = []
      window.probe.targets = []
    })
    await send({ type: 'toggle' })
    await waitFor((s) => !s.playing, 'paused')
    await w.waitForTimeout(100)
    assert.equal(await w.evaluate(() => window.probe.ramps.some(([value]) => value === 0)), false)
    assert.equal((await read()).prefs.rate, rate)
  } finally {
    await w.evaluate(() => window.probe.cleanup())
  }
  await restart()
  assert.equal(await captureRate(), original)
  console.log('PASS fixed and automatic AudioContext rates, fade, smooth pause and FIR delay')
}

async function navigation({ w, set, read, page, el, close, command, send, id, waitFor }) {
  await set({ tipsMode: 'off', tipsTouch: false, wheelStep: 90, reduce: true, remaining: false })
  await page('general')
  const help = el('.pref-page .setting-lesson button').first()
  assert.equal(await help.count(), 0)
  await set({ tipsTouch: true })
  await help.click()
  assert.equal(await help.getAttribute('aria-expanded'), 'true')
  await set({ tipsTouch: false })
  await help.waitFor({ state: 'detached' })
  await page('playback')
  const area = el('.pref-page[data-page=playback]')
  for (const wheelStep of [90, 320]) {
    await set({ wheelStep })
    await w.evaluate(() => new Promise(requestAnimationFrame))
    await area.evaluate((el) => (el.scrollTop = 0))
    await area.dispatchEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true })
    assert.ok(Math.abs((await area.evaluate((el) => el.scrollTop)) - wheelStep) <= 1, 'scroll ' + wheelStep)
  }
  await close()
  await send({ type: 'play', ids: [id] })
  await waitFor((s) => s.duration > 120, 'duration')
  const time = el('footer .time').last()
  await time.click()
  await w.waitForFunction(() =>
    document.querySelector('footer .time[data-tip]')?.textContent?.includes('−')
  )
  assert.equal((await read()).prefs.remaining, true)
  await command('remaining', '显示剩余时间')
  await w.waitForFunction(
    () => !document.querySelector('footer .time[data-tip]')?.textContent?.includes('−')
  )
  assert.equal((await read()).prefs.remaining, false)
  console.log('PASS touch help opt-in, actual scroll distances and time toggle from both entries')
}
async function lyrics(api) {
  const { send, read, set, id, other, path, waitFor } = api
  const base = path.slice(0, -4)
  writeFileSync(base + '.lrc', '[00:05]這裡風聲很輕\n[00:19]下一行')
  writeFileSync(base + '.trans.lrc', '[00:05]Quiet wind')
  await set({
    script: 'original',
    traditionalLyric: false,
    deskMode: 'single',
    translation: true,
    miniCurrentRow: 'sub',
    miniNext: false,
    deskSimulate: false,
    deskCountdown: true,
    reduce: false,
    followSystemMotion: false,
    lock: false,
    speed: 0.5
  })
  await send({ type: 'play', ids: [other] })
  await send({ type: 'play', ids: [id] })
  await waitFor((s) => s.lines.some((l) => l.text.includes('這裡')), 'original script')
  const windowFor = async (role) => {
    const opened =
      api.app.windows().find((win) => win.url().endsWith('#' + role)) || api.app.waitForEvent('window')
    await send({ type: role })
    const frame = await opened
    frame.setDefaultTimeout(6500)
    await frame.waitForURL(new RegExp('#' + role + '$'))
    return frame
  }
  const desk = await windowFor('desktop')
  const seek = async (time) => send({ type: 'seek', session: (await read()).session, time })
  await seek(2.35)
  const dots = desk.locator('.desk-dots').first()
  await dots.waitFor()
  await set({ deskCountdown: false })
  await dots.waitFor({ state: 'hidden' })
  await seek(6)
  const line = desk.locator('.desk-text').first()
  await desk.waitForFunction(() => document.querySelector('.desk-text')?.textContent.includes('風聲'))
  assert.equal(await line.locator('.sweep').count(), 0)
  await set({ deskSimulate: true, script: 'cn' })
  await line.locator('.sweep').waitFor()
  await desk.waitForFunction(() =>
    document.querySelector('.desk-text')?.textContent.includes('这里风声很轻')
  )
  await set({ traditionalLyric: true })
  await desk.waitForFunction(() => document.querySelector('.desk-text')?.textContent.includes('風聲'))
  await set({ traditionalLyric: false })
  await desk.waitForFunction(() =>
    document.querySelector('.desk-text')?.textContent.includes('这里风声很轻')
  )
  const mini = await windowFor('mini')
  await mini.locator('.mini-lyric b').filter({ hasText: 'Quiet wind' }).first().waitFor()
  await set({ miniCurrentRow: 'text' })
  await mini.locator('.mini-lyric b').filter({ hasText: '这里风声很轻' }).first().waitFor()
  await send({ type: 'main' })
  await send({ type: 'toggle' })
  console.log(
    'PASS countdown, simulated sweep, script override and restored character form, mini translation'
  )
  await send({ type: 'recenter' })
  await desk.waitForTimeout(400)
  const move = async (enabled) => {
    await set({ deskReturnMotion: enabled })
    const start = await api.app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#desktop'))
      const b = win.getBounds()
      win.setPosition(b.x, b.y - 150)
      const original = win.setBounds
      const rows = (globalThis.recenterRows = [])
      win.setBounds = function (bounds, ...args) {
        rows.push(bounds.y)
        return original.call(this, bounds, ...args)
      }
      globalThis.endRecenter = () => {
        win.setBounds = original
        return rows
      }
      return b.y
    })
    await send({ type: 'recenter' })
    await desk.waitForTimeout(420)
    const rows = await api.app.evaluate(() => globalThis.endRecenter())
    console.log('return motion', enabled, start, rows)
    assert.ok(Math.abs(rows.at(-1) - start) <= 2)
    assert.equal(
      rows.some((y) => y > start - 140 && y < start - 10),
      enabled
    )
  }
  await move(true)
  await move(false)
  console.log('PASS desktop recenter with and without animation')
}

async function curves({ send, set, id, other, w, waitFor, read }) {
  await w.evaluate(() => {
    const ramp = AudioParam.prototype.linearRampToValueAtTime
    AudioParam.prototype.linearRampToValueAtTime = function (value, time) {
      const history = window.slopes
      const series = history.get(this) || []
      series.push(value)
      history.set(this, series)
      return ramp.call(this, value, time)
    }
    window.slopes = new Map()
  })
  for (const [curve, seconds, mixRing, mixCard] of [
    ['linear', 6, true, false],
    ['power', 6, false, true],
    ['power', 3, true, true]
  ]) {
    await set({
      transition: 'crossfade',
      crossfadeSeconds: seconds,
      crossfadeCurve: curve,
      adaptiveMix: false,
      reduce: false,
      followSystemMotion: false,
      mixRing,
      mixCard,
      mode: 103
    })
    await send({ type: 'play', ids: [id, other], index: 0 })
    await waitFor((s) => s.playing && s.duration > 120 && s.time > 0.1, 'started')
    await w.evaluate(() => window.slopes.clear())
    await send({ type: 'seek', session: (await read()).session, time: 130 - seconds - 1.2 })
    await w.waitForFunction(() => [...window.slopes.values()].filter((a) => a.length >= 32).length >= 2)
    const gains = await w.evaluate(() =>
      [...window.slopes.values()].filter((a) => a.length >= 32).map((a) => a[15])
    )
    console.log(curve, gains)
    for (const v of gains) assert.ok(Math.abs(v - (curve === 'power' ? Math.SQRT1_2 : 0.5)) < 0.001)
    const ring = w.locator('.playback-mix-ring')
    const card = w.locator('.dock-card .playback-mix-card')
    if (seconds >= 5) {
      await (mixRing ? ring : card).waitFor()
      assert.equal(await (mixRing ? card : ring).count(), 0)
    } else assert.equal(await ring.or(card).count(), 0)
    await send({ type: 'stop' })
    await ring.or(card).waitFor({ state: 'detached' })
  }
}
async function cache({ profile, set, restart }) {
  const dir = join(profile, 'media-cache'),
    file = join(dir, 'e'.repeat(64) + '.wav'),
    user = join(dir, 'other.wav')
  mkdirSync(dir, { recursive: true })
  const fill = (kb = 2048) => writeFileSync(file, Buffer.alloc(1024 * kb))
  await set({ cacheLimit: 1, cachePolicy: 'manual' })
  writeFileSync(user, 'protected')
  fill()
  await restart()
  assert.ok(existsSync(file))
  await set({ cachePolicy: 'trim' })
  assert.ok(!existsSync(file))
  await set({ cachePolicy: 'overflow' })
  fill(128)
  await restart()
  assert.ok(existsSync(file))
  fill()
  await restart()
  assert.ok(!existsSync(file))
  await set({ cachePolicy: 'exit' })
  fill(128)
  await restart()
  assert.ok(!existsSync(file))
  assert.equal(readFileSync(user, 'utf8'), 'protected')
  console.log('PASS manual, trim, overflow, exit with unrelated file')
}
async function imports({ profile, set, app, send, read }) {
  const dir = join(profile, 'new'),
    sub = join(dir, 'sub')
  mkdirSync(sub, { recursive: true })
  writeFileSync(join(dir, 'long.wav'), guideWave(11))
  writeFileSync(join(dir, 'short.wav'), guideWave(2))
  writeFileSync(join(sub, 'nested.wav'), guideWave(12))
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
  }, dir)
  for (const [recursive, minimum, expected] of [
    [false, 5, ['long.wav']],
    [true, 5, ['long.wav', 'nested.wav']],
    [true, 0, ['long.wav', 'nested.wav', 'short.wav']]
  ]) {
    await set({ recursive, minimum })
    await send({ type: 'folder' })
    const found = Object.values((await read()).tracks)
      .filter((t) => ['long.wav', 'short.wav', 'nested.wav'].includes(t.filename))
      .map((t) => t.filename)
      .sort()
    assert.deepEqual(found, expected)
    console.log(recursive, minimum, found)
  }
}

async function wall({ id, other, send, set, read, w, el, waitFor }) {
  await set({ clickView: 'covers', wallFollow: false, reduce: true })
  await el('[data-track]').first().dblclick()
  const grid = el('.cover-wall')
  await grid.waitFor()
  await send({ type: 'play', ids: Array.from({ length: 150 }, (_, i) => (i % 2 ? id : other)), index: 0 })
  const entries = (await read()).queue
  assert.equal(entries.length, 150)
  await el('.wall-collection select').selectOption('')

  await w.waitForFunction(() => document.querySelector('.cover-wall')?.scrollHeight > 1000)
  const select = async (i) => {
    await send({ type: 'select', id: entries[i].key })
    await waitFor((s) => s.current === entries[i].key, 'new current')
    await w.waitForTimeout(250)
    return grid.evaluate((el) => el.scrollTop)
  }
  assert.equal(await select(145), 0)
  await select(0)
  await set({ wallFollow: true })
  assert.ok((await select(145)) > 300)
  assert.equal(await select(0), 0)
  console.log('PASS manual and automatic follow across duplicate entries')
}

async function scenes({ set, send, el, read, w, id }) {
  const canvas = el('main > .ambient')
  const frame = async () => {
    await w.waitForTimeout(470)
    return canvas.evaluate((el) => {
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(el, 0, 0, 60, 40)
      return Array.from(ctx.getImageData(0, 0, 60, 40).data)
    })
  }
  const diff = (a, b) => a.reduce((n, v, i) => n + Math.abs(v - b[i]), 0)
  const picture = (patch) =>
    send({
      type: 'picture',
      key: 'home',
      value: {
        source: 'gradient',
        texture: 'fluid',
        motion: 'flow',
        strength: 100,
        adaptive: true,
        blur: 0,
        shade: 0,
        brightness: 100,
        saturation: 100,
        hue: 0,
        fade: 0,
        ...patch
      }
    })
  await set({
    reduce: false,
    followSystemMotion: false,
    powerSave: false,
    reduceBackground: false,
    stillHome: true,
    readable: false
  })
  await picture({})
  const before = await frame()
  await set({ blur: 85 })
  const soft = await frame()
  await set({ shade: 80 })
  const dark = await frame()
  console.log('blur & shade', diff(before, soft), diff(soft, dark), (await read()).scenes.home)
  assert.ok(diff(before, soft) > 1000 && diff(soft, dark) > 1000)
  await picture({ source: 'solid', texture: 'original', color: '#888888', motion: 'still' })
  const plain = await frame()
  await set({ readable: true })
  const readable = await frame()
  console.log('contrast', diff(plain, readable))
  assert.ok(diff(plain, readable) > 1000)
  await picture({})
  await send({ type: 'play', ids: [id] })
  assert.equal(diff(await frame(), await frame()), 0)
  await set({ stillHome: false })
  assert.ok(diff(await frame(), await frame()) > 1000)
  await set({ stillHome: true })
  assert.equal(diff(await frame(), await frame()), 0)
  console.log('PASS pause backdrop only during playback')
}

const nc = 'NC-fixture',
  video = 'NC-film'
const item = {
  id: nc,
  source: 'NC',
  remote: { id: 13 },
  artist: 'Test',
  album: '',
  duration: 5,
  format: 'NC',
  title: 'Fixture'
}
export const mediaTracks = {
  [nc]: item,
  'NC-two': { ...item, id: 'NC-two', title: 'Two' },
  'NC-three': { ...item, id: 'NC-three', title: 'Three' },
  [video]: { ...item, id: video, remote: { id: 15 }, video: true, title: 'Film', duration: 6 }
}
async function fixtures({ app, profile, set }, movie = false) {
  const { flacFixture } = await import('../helpers/flac-fixture.mjs')
  const flac = flacFixture(profile, 215)
  if (movie) (await import('../helpers/hls-sample.mjs')).sample(profile)
  await set({
    autoSwitch: false,
    autoUpgrade: false,
    javaResolvers: false,
    onlineLyrics: false,
    crossLyrics: 'off',
    lyricMemory: true,
    diskCache: false,
    memoryReplay: false,
    autoDetectChorus: false,
    mode: 103
  })
  await app.evaluate(
    ({ shell, Notification }, data) => {
      const calls = (globalThis.requests = [])
      shell.openPath = async (path) => {
        calls.push(path === data.profile ? 'folder' : 'unexpected')
        return ''
      }
      Notification.isSupported = () => true
      Notification.prototype.show = function () {
        calls.push('notify')
      }
      globalThis.fetch = async (input) => {
        const url = new URL(input)
        const path = url.pathname
        calls.push(path)
        if (path.includes('song/lyric'))
          return Response.json({ code: 200, lrc: { lyric: '[00:00.00]Test lyrics\n[00:02.00]Line two' } })
        if (path.includes('song/detail'))
          return Response.json({
            code: 200,
            songs: [{ id: 13, name: 'Sync', ar: [{ name: 'Test' }], dt: 130000, al: { name: 'Test' } }],
            privileges: []
          })
        if (path.includes('search'))
          return Response.json({
            code: 200,
            result: {
              songCount: 1,
              songs: [
                {
                  id: 13,
                  name: 'Sync',
                  artists: [{ name: 'Test' }],
                  ar: [{ name: 'Test' }],
                  duration: 130000,
                  dt: 130000,
                  album: { name: 'Test' }
                }
              ]
            }
          })
        if (path.includes('player/url'))
          return Response.json({
            code: 200,
            data: [
              {
                code: 200,
                id: 13,
                br: 999000,
                type: 'flac',
                canDownload: true,
                freeTrialInfo: null,
                url: 'https://cdn.music.126.net/fixture.flac'
              }
            ]
          })
        if (path.includes('play/mv/url')) return Response.json({ code: 200, data: null })
        if (path.includes('mv/detail'))
          return Response.json({
            code: 200,
            data: {
              id: 15,
              brs: Object.fromEntries(
                [240, 480, 720].map((n) => [n, 'https://a.vod.126.net/' + n + '.mp4'])
              )
            }
          })
        if (path.endsWith('.flac') || path.endsWith('.mp4')) {
          const v = path.endsWith('.mp4')
          const buf = Buffer.from(v ? data.mp4 : data.flac, 'base64')
          return new Response(buf, {
            headers: {
              'Content-Type': v ? 'video/mp4' : 'audio/flac',
              'Content-Length': String(buf.length)
            }
          })
        }
        return new Response(null, { status: 404 })
      }
    },
    {
      profile,
      flac: flac.toString('base64'),
      mp4: movie ? readFileSync(join(profile, 'sample.mp4'), 'base64') : ''
    }
  )
  return () => app.evaluate(() => globalThis.requests)
}
async function videoQuality(api) {
  const calls = await fixtures(api, true)
  const { send, set, waitFor, read } = api
  await set({ mvQuality: 480 })
  await send({ type: 'play', ids: [video] })
  try {
    await waitFor((s) => s.playing && s.time > 0.15, '480p playing')
    assert.ok((await calls()).includes('/480.mp4'))
    const session = (await read()).session
    await set({ mvQuality: 1080 })
    await waitFor((s) => s.session !== session && s.playing && s.time > 0.2, '720p playing')
    assert.ok((await calls()).includes('/720.mp4'))
  } finally {
    console.log(await calls())
  }
}
async function network(api) {
  const calls = await fixtures(api)
  const { send, set, waitFor, read, w, el, id } = api
  const play = async (ids) => {
    await send({ type: 'play', ids, index: 0 })
    await waitFor((s) => s.playing && s.time > 0.08, 'playback')
  }
  const lyric = () => waitFor((s) => s.lines.some((l) => l.text === 'Test lyrics'), 'lyrics')
  const hits = async () => (await calls()).filter((s) => s.includes('song/lyric')).length
  try {
    await set({ transition: 'crossfade', crossfadeSeconds: 2, preloadSeconds: 5 })
    await el('main').waitFor()
    await play([id, nc])
    await send({ type: 'seek', session: (await read()).session, time: 109 })
    await waitFor((s) => s.time > 109.45, 'far from boundary')
    assert.ok(!(await calls()).some((p) => p.includes('search') || p.includes('player/url')))
    await set({ preloadSeconds: 30 })
    await api.app.evaluate(async () => {
      for (let i = 0; i < 40 && !globalThis.requests.includes('/fixture.flac'); i++)
        await new Promise((r) => setTimeout(r, 50))
    })
    assert.ok((await calls()).includes('/fixture.flac'))
    await set({ transition: 'normal', onlineLyrics: true, preferredLyrics: 'NC' })
    await lyric()
    await set({ onlineLyrics: false })
    await waitFor((s) => !s.lines.length, 'clears online lookup')
    await play([nc])
    await lyric()
    const first = await hits()
    await play([id])
    await play([nc])
    await lyric()
    assert.equal(await hits(), first)
    await set({ lyricMemory: false })
    await play([id])
    await play([nc])
    await lyric()
    assert.ok((await hits()) > first)
    for (const showSheetButton of [true, false, true]) {
      await set({ showSheetButton })
      await el('.track-more').first().click()
      await el('[data-icon=playbackTools]').first().waitFor()
      assert.equal(await el('[data-icon=sheetMusic]').first().isVisible(), showSheetButton)
      await w.keyboard.press('Escape')
    }
    const opened = api.app.waitForEvent('window')
    await send({ type: 'mini' })
    const mini = await opened
    mini.setDefaultTimeout(6500)
    await mini.locator('[data-icon=miniTools]').first().click()
    await mini.locator('.mini-actions [data-icon=sheetMusic]').waitFor()
    await set({ showSheetButton: false })
    await mini.locator('.mini-actions [data-icon=sheetMusic]').waitFor({ state: 'detached' })
    await set({ showSheetButton: true })
    await mini.locator('.mini-actions [data-icon=sheetMusic]').waitFor()
  } finally {
    console.log(await calls())
  }
}

async function downloads(api) {
  const calls = await fixtures(api)
  const { send, set, waitFor, profile, read } = api
  const { parseFile } = await import('music-metadata')
  await set({ downloadLyrics: false })
  for (const [id, downloadAfter, embedLyrics] of [
    [nc, 'folder', true],
    ['NC-two', 'notify', false],
    ['NC-three', 'none', false]
  ]) {
    await set({ downloadAfter, embedLyrics })
    const before = readdirSync(profile)
    try {
      console.log('enqueue', id, await send({ type: 'download', id }))
      await waitFor((s) => s.jobs.some((j) => j.id === id && j.state === '已完成'), 'complete')
      const name = readdirSync(profile).find((f) => !before.includes(f) && f.endsWith('.flac'))
      assert.ok(name)
      const tags = (await parseFile(join(profile, name))).common
      assert.equal(JSON.stringify(tags.lyrics || []).includes('Test lyrics'), embedLyrics)
      assert.ok(!readdirSync(profile).some((f) => f.endsWith('.lrc')))
    } finally {
      console.log(
        (await read()).jobs.map((j) => [j.id, j.state, j.embeddedLyrics, j.error]),
        await calls()
      )
    }
  }
  assert.deepEqual(
    (await calls()).filter((s) => !s.startsWith('/')),
    ['folder', 'notify']
  )
}
async function placement({ id, other, w, el, read, send, set }) {
  await send({ type: 'play', ids: [id, id], index: 0 })
  for (const [queuePlacement, label, order] of [
    ['insert', '下一首播放', [id, other, id]],
    ['append', '追加到队尾', [id, other, id, other]]
  ]) {
    await set({ queuePlacement })
    await el('[data-track=Other]').first().click({ button: 'right' })
    await w.getByRole('menuitem', { name: '全选当前列表' }).click()
    await el('[data-track=Other]').first().click()
    await w.getByRole('button', { name: label, exact: true }).first().click()
    assert.deepEqual(
      (await read()).queue.map((e) => e.id),
      order
    )
  }
}

async function pulse({ app, set, send, read, w, id, other, el, path }) {
  // Provide only the missing model output on the existing AutoMix session.
  const beats = { beatTimes: [0.5, 1, 1.5, 2], downbeats: [0.5] }
  await app.evaluate(({ BrowserWindow }, beats) => {
    const main = BrowserWindow.getAllWindows().find((win) =>
      win.webContents.getURL().includes('index.html')
    ).webContents
    const send = main.send.bind(main)
    main.send = (type, data, ...rest) =>
      send(
        type,
        type === 'state' && data?.autoMix?.session === data?.session && !!data?.autoMix
          ? { ...data, autoMix: { ...data.autoMix, analysis: beats } }
          : data,
        ...rest
      )
  }, beats)
  writeFileSync(path.replace('.wav', '.lrc'), '[00:00.00]Test\n[00:20.00]Fixture')
  await set({
    transition: 'automix',
    mixNeural: false,
    mixStems: false,
    foliaAnalysis: false,
    foliaBeatPulse: false,
    style: 'sonnet',
    foliaRandom: false,
    mode: 103
  })
  await w.evaluate(() => {
    const post = MessagePort.prototype.postMessage
    MessagePort.prototype.postMessage = function (m, ...rest) {
      if (m?.config?.mode === 'sonnet') window.probe = m.config
      return post.call(this, m, ...rest)
    }
  })
  await send({ type: 'play', ids: [id, other], index: 0 })
  await el('.open-cover').first().click()
  await w.waitForFunction(() => !!window.probe)
  assert.ok(!(await w.evaluate(() => window.probe.analysis)))
  try {
    await set({ foliaBeatPulse: true })
    await w.waitForFunction(() => !!window.probe.analysis)
    assert.deepEqual(await w.evaluate(() => window.probe.analysis), beats)
    await set({ foliaBeatPulse: false })
    await w.waitForFunction(() => !window.probe.analysis)
  } finally {
    console.log(
      'AutoMix',
      (await read()).autoMix?.status,
      'stage analysis',
      await w.evaluate(() => !!window.probe?.analysis)
    )
  }
}

async function windows({ app, set, read, profile }) {
  // Hidden app windows intentionally suppress OS integration. Run the same
  // controller on two never-shown windows and observe the native calls.
  const { build } = await import('vite')
  const target = join(profile, 'window-effects')
  await build({
    configFile: false,
    logLevel: 'error',
    build: {
      outDir: target,
      lib: {
        entry: 'src/main/windows/preferenceEffects.ts',
        formats: ['cjs'],
        fileName: () => 'windows.cjs'
      }
    }
  })
  const samples = []
  for (const [miniClickThrough, miniSkipTaskbar, miniTop, deskTop, tray] of [
    [false, false, false, true, true],
    [true, false, true, false, true],
    [false, true, true, true, true],
    [true, true, false, false, false]
  ]) {
    await set({ miniClickThrough, miniSkipTaskbar, miniTop, deskTop })
    samples.push({ prefs: (await read()).prefs, tray })
  }
  const states = await app.evaluate(
    ({ BrowserWindow }, { file, samples }) => {
      const { syncMiniWindow, miniInteraction, windowPin } = process.getBuiltinModule('module').createRequire(file)(
        file
      )
      const mini = new BrowserWindow({ show: false, alwaysOnTop: windowPin('mini', samples[0].prefs) })
      const desk = new BrowserWindow({ show: false, alwaysOnTop: windowPin('desktop', samples[0].prefs) })
      let locked,
        skip,
        closed = 0
      const ignore = mini.setIgnoreMouseEvents.bind(mini)
      const taskbar = mini.setSkipTaskbar.bind(mini)
      mini.setIgnoreMouseEvents = (value) => {
        ignore(value)
        locked = value
      }
      mini.setSkipTaskbar = (value) => {
        taskbar(value)
        skip = value
      }
      try {
        return samples.map(({ prefs, tray }, index) => {
          syncMiniWindow(mini, miniInteraction(prefs, tray, process.platform === 'darwin'), () => closed++)
          if (index) {
            mini.setAlwaysOnTop(windowPin('mini', prefs))
            desk.setAlwaysOnTop(windowPin('desktop', prefs))
          }
          return [
            locked,
            skip,
            mini.isAlwaysOnTop(),
            desk.isAlwaysOnTop(),
            closed,
            mini.isVisible() || desk.isVisible()
          ]
        })
      } finally {
        desk.destroy()
        mini.destroy()
      }
    },
    { samples, file: join(target, 'windows.cjs') }
  )
  console.log(states)
  const mac = process.platform === 'darwin'
  assert.deepEqual(states, [
    [false, mac ? undefined : false, false, true, 0, false],
    [true, mac ? undefined : false, true, false, 1, false],
    [false, mac ? undefined : true, true, true, 1, false],
    [false, mac ? undefined : false, false, false, 1, false]
  ])
}

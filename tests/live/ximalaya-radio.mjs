// Run after npm run build. Public catalogue, temporary library, muted output.
import assert from 'node:assert/strict'
import { recommendationTab } from '../e2e/recommendation-tab.mjs'
import { spawnSync } from 'node:child_process'
import { readFileSync, mkdtempDisposableSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'LightMusic-xm-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  env,
  args: [resolve(process.env.LIGHTMUSIC_TEST_APP || '.'), '--mute-audio']
})
try {
  const w = await app.firstWindow()
  const errors = []
  w.setDefaultTimeout(18000)
  w.on('pageerror', (e) => errors.push(e.name))
  w.on('response', (r) => {
    if (r.url().startsWith('light://hls/XM-') && r.status() !== 200) console.log('HLS error', r.status())
  })
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const read = () =>
    w.evaluate(async () => {
      const state = await window.light.initial()
      const proof = document.querySelector('#audio-system')?.dataset
      return {
        time: state.time,
        player: state.mePlayback,
        session: state.session,
        playing: state.playing,
        error: !!state.error,
        clock: Number(proof?.clock),
        peak: Number(proof?.peak),
        current: Number(proof?.session) === state.session,
        duration: state.duration,
        id: state.tracks[state.queue.find((e) => e.key === state.current)?.id]?.resourceId
      }
    })
  async function check(goal, limit = 24000) {
    const end = Date.now() + limit
    let last
    do {
      last = await read()
      if (goal(last)) return last
      if (last.error) break
      await w.waitForTimeout(140)
    } while (Date.now() < end)
    throw Error(JSON.stringify(last))
  }
  await send({
    type: 'settings',
    patch: {
      autoSwitch: false,
      autoUpgrade: false,
      skipFailed: false,
      preload: false,
      javaResolvers: false,
      diskCache: false
    }
  })
  const get = (kind, term = '', page = 1) =>
    w.evaluate((a) => window.light.discover(...a), [kind, term, page, 'XM'])
  const playing = (id, start = 0) =>
    check((v) => v.id === id && v.current && v.playing && v.clock > start + 0.6 && v.peak > 0)
  if (process.argv.includes('--record')) {
    const path = join(profile.path, 'clip.aac')
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = async () => ({ filePath: path, canceled: false })
    }, path)
    await w.locator('aside .nav').filter({ hasText: '推荐' }).first().click()
    await w.getByLabel('推荐音源', { exact: true }).selectOption('XM')
    await recommendationTab(w, 'FM 直播电台')
    const panel = w.locator('.xm-panel')
    await panel.waitFor()
    await panel.getByLabel('分类', { exact: true }).selectOption('14_0_0')
    await w.locator('.catalogue-scroll[aria-busy=false]').waitFor()
    await w.locator('.tile[data-result-id*="fm_"] > button').first().click()
    const live = w.locator('.xm-live')
    await live.waitFor()
    await live.locator('.xm-record').click()
    const state = () => w.evaluate(async () => (await window.light.initial()).fmRecording)
    await live.locator('.xm-recording').filter({ hasText: '录制中' }).waitFor()
    await live.getByRole('button', { name: '昨天', exact: true }).click()
    await live.locator('.xm-replay').last().click()
    const a = await check(
      (v) => v.id?.startsWith('fm_back_') && v.playing && v.current && v.clock > 0.5 && v.peak > 0
    )
    console.log('UI playback', a.duration, a.peak)
    await live.locator('.xm-replay').last().click()
    await check((v) => !v.playing)
    await live.getByRole('button', { name: '明天', exact: true }).click()
    assert.equal(await live.locator('.xm-replay').count(), 0)
    await live.locator('.xm-listen').click()
    await check((v) => /^fm_\d+$/.test(v.id) && v.playing && v.clock > 0.5 && v.peak > 0)
    await live.locator('.xm-listen').click()
    await check((v) => !v.playing)
    const limit = Date.now() + 39000
    while (Date.now() < limit && (await state())?.seconds < 28) await w.waitForTimeout(400)
    assert.ok((await state()).seconds >= 28, JSON.stringify(await state()))
    await live.locator('.xm-record').click()
    await live.locator('.xm-recording').filter({ hasText: '录制已保存' }).waitFor()
    const capture = await state()
    const clip = readFileSync(path)
    console.log('captured', capture.key, capture.phase, capture.seconds, capture.missed, clip.length)
    assert.ok(capture.seconds >= 28)
    assert.equal(capture.missed, 0)
    const gst = resolve('resources/gstreamer'),
      bin = join(gst, 'bin')
    const result = spawnSync(
      join(bin, 'gst-launch-1.0.exe'),
      [
        '-q',
        'fdsrc',
        'fd=0',
        '!',
        'aacparse',
        '!',
        'avdec_aac',
        '!',
        'audioconvert',
        '!',
        'audioresample',
        '!',
        'audio/x-raw,format=S16LE,channels=1,rate=16000',
        '!',
        'fdsink',
        'fd=1'
      ],
      {
        input: clip,
        windowsHide: true,
        timeout: 13000,
        maxBuffer: 6 * 1024 * 1024,
        env: {
          ...process.env,
          PATH: bin + ';' + process.env.PATH,
          GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
          GST_REGISTRY_FORK: 'no',
          GST_PLUGIN_PATH: '',
          GST_REGISTRY: join(profile.path, 'cache.bin'),
          GST_PLUGIN_SCANNER: join(gst, 'libexec/gstreamer-1.0/gst-plugin-scanner.exe')
        }
      }
    )
    assert.equal(result.status, 0)
    const pcm = result.stdout
    let peak = 0
    for (let i = 0; i + 1 < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)))
    assert.ok(peak > 0 && Math.abs(pcm.length / 32000 - capture.seconds) < 1)
    console.log('decoded seconds / peak', pcm.length / 32000, peak)
    await live.locator('.xm-record').click()
    await live.locator('.xm-recording').filter({ hasText: '未能录制' }).waitFor()
    assert.deepEqual(readFileSync(path), clip)
    assert.deepEqual(errors, [])
    console.log('PASS recording UI and exclusive creation')
  } else if (process.argv.includes('--replay')) {
    for (const radio of ['fm_1011', 'fm_966']) {
      const station = (await get('radioId', radio)).xm.station
      const days = station.days
      assert.ok(days[0].some((t) => t.replay) && !days[2].some((t) => t.replay))
      const slot = days[0].filter((t) => t.replay).at(-1)
      const t = await w.evaluate(
        async (slot) => (await window.light.discover('radioId', slot.replay, 1, 'XM', true)).songs[0],
        slot
      )
      console.log('slot', radio, slot.start, slot.end, t.duration)
      await send({ type: 'play', ids: [t.id] })
      const start = await playing(slot.replay)
      await send({ type: 'seek', time: 120, session: start.session })
      const resumed = await playing(slot.replay, 121)
      assert.ok(Math.abs(resumed.duration - t.duration) <= 15)
      console.log('replay, seek, peak', start.clock, resumed.clock, resumed.peak, resumed.duration)
    }
    await send({ type: 'toggle' })
    assert.deepEqual(errors, [])
    console.log('PASS replay')
  } else if (process.argv.includes('--website')) {
    const album = await get('radioId', '291718')
    const sample = album.songs.find((s) => s.resourceId === '1035341215') || album.songs[0]
    for (const t of [sample, album.songs.find((s) => s.id !== sample.id)]) {
      console.log('public sound', t.resourceId, t.duration)
      await send({ type: 'play', ids: [t.id] })
      const first = await check((s) => s.player === 'ready' && s.time >= 2 && s.id === t.resourceId, 35000)
      assert.ok(Math.abs(first.duration - t.duration) < 3)
      await send({ type: 'toggle' })
      await w.waitForTimeout(1300)
      const paused = await read()
      assert.ok(!paused.playing && Math.abs(first.time - paused.time) < 0.6)
      await send({ type: 'seek', time: 42, session: first.session })
      await check((s) => Math.abs(s.time - 42) < 0.6 && !s.playing)
      await send({ type: 'toggle' })
      const next = await check((s) => s.player === 'ready' && s.time > 44 && s.playing)
      console.log('ready / pause / resumed', first.time, paused.time, next.time)
    }
    await send({ type: 'toggle' })
    assert.deepEqual(errors, [])
    console.log('PASS website')
  } else {
    const id = 'fm_1011'
    const t = (await get('radioId', id)).songs[0]
    if (process.argv.includes('--network')) {
      // Only this test instance's FM requests are affected. Keep real manifests,
      // TS segments, the protocol handler, hls.js, Web Audio and the app clock.
      await app.evaluate(() => {
        const request = globalThis.fetch
        const sim = (globalThis.fmTest = { mode: 'normal', drops: 0, limited: 0, offline: 0, ok: 0 })
        globalThis.fetch = async (input, options) => {
          const u = new URL(input.url || input)
          if (!['live.ximalaya.com', 'broadcast.tx.xmcdn.com'].includes(u.hostname))
            return request(input, options)
          if (sim.mode === 'offline') {
            sim.offline++
            throw Error('Offline')
          }
          if (sim.mode === 'slow') {
            sim.limited++
            await new Promise((done) => setTimeout(done, 600))
            if (sim.drops < 2 && sim.limited % 4 === 0) {
              sim.drops++
              return new Response(null, { status: 503 })
            }
            const r = await request(input, options)
            const bytes = new Uint8Array(await r.arrayBuffer())
            let pos = 0
            return new Response(
              new ReadableStream({
                async pull(c) {
                  await new Promise((done) => setTimeout(done, 125))
                  c.enqueue(bytes.slice(pos, pos + 2048))
                  pos += 2048
                  if (pos >= bytes.length) c.close()
                }
              }),
              { status: r.status }
            )
          }
          sim.ok++
          return request(input, options)
        }
      })
    }
    await send({ type: 'play', ids: [t.id] })
    const a = await playing(id)
    const mode = (name) =>
      app.evaluate((_, name) => {
        globalThis.fmTest.mode = name
        return { ...globalThis.fmTest }
      }, name)
    async function hold(seconds) {
      const start = await read()
      let state = start,
        peaks = 0,
        stalls = 0
      for (let k = 0; k < seconds; k += 5) {
        await w.waitForTimeout(5000)
        const prev = state
        state = await read()
        assert.ok(
          state.playing && !state.error && state.session === a.session && state.id === id,
          JSON.stringify(state)
        )
        if (state.peak > 0) peaks++
        if (state.clock <= prev.clock + 0.2) stalls++
        if (k % 30 === 25 || k + 5 >= seconds)
          console.log(
            'seconds, clock delta, signal samples, stalls',
            k + 5,
            (state.clock - start.clock).toFixed(2),
            peaks,
            stalls
          )
      }
      return { peaks, stalls, delta: state.clock - start.clock }
    }
    if (process.argv.includes('--network')) {
      const recording = process.argv.includes('--capture-outage')
      if (recording) {
        const out = join(profile.path, 'offline.aac')
        await app.evaluate(({ dialog }, filePath) => {
          dialog.showSaveDialog = async () => ({ filePath, canceled: false })
        }, out)
        await send({ type: 'fmRecord', id })
      }
      await mode('slow')
      const slow = await hold(70)
      console.log(await mode('offline'))
      assert.ok(slow.peaks && slow.delta > 55)
      const outage = await hold(60)
      if (recording) {
        const state = await w.evaluate(async () => (await window.light.initial()).fmRecording)
        console.log('capture during outage', state?.phase, state?.seconds)
        assert.equal(state.phase, 'retry')
      }
      const stats = await mode('normal')
      console.log(stats)
      assert.ok(stats.offline && outage.stalls > 0)
      const t0 = Date.now()
      const stalled = await read()
      // HLS starts a new timeline on reattachment. Ignore stale signal from before the outage.
      const ok = await check(
        (v) =>
          v.current && v.id === id && v.playing && Math.abs(v.clock - stalled.clock) > 0.4 && v.peak > 0
      )
      await check((v) => v.clock > ok.clock + 2 && v.peak > 0)
      console.log('recovered including 2s signal check (ms)', Date.now() - t0)
      if (recording) {
        const state = () => w.evaluate(async () => (await window.light.initial()).fmRecording)
        const end = Date.now() + 20000
        while (Date.now() < end && (await state()).phase !== 'active') await w.waitForTimeout(400)
        await send({ type: 'fmRecord', id: '' })
        const saved = await state()
        console.log('capture after outage', saved.phase, saved.seconds, saved.missed)
        assert.ok(saved.phase === 'saved' && saved.missed > 0)
      }
      await mode('offline')
      await send({ type: 'toggle' })
      await w.waitForTimeout(3000)
      const off = await mode('normal')
      await w.waitForTimeout(9000)
      assert.equal((await read()).playing, false)
      assert.equal((await mode('normal')).ok, off.ok)
      await send({ type: 'toggle' })
      await playing(id)
    } else {
      const seconds = Number(process.env.XM_HOLD || 900)
      const normal = await hold(seconds)
      assert.ok(normal.peaks && normal.delta > seconds * 0.96 && !normal.stalls)
    }
    await send({ type: 'toggle' })
    assert.deepEqual(errors, [])
    console.log('PASS FM')
  }
} finally {
  await app.close()
}

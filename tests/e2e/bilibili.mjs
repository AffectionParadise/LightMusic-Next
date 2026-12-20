// Opt-in live regression. Public samples, no account or alternate sources.
// The permitted download stays in this run's isolated profile.
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'

const profile = mkdtempSync(join(tmpdir(), 'lm-bi-live-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(16000)
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((input) => window.light.send(input), c)
  const discover = (kind, term, page = 1) =>
    w.evaluate(([k, t, p]) => window.light.discover(k, t, p, 'BI'), [kind, term, page])
  await send({
    type: 'settings',
    patch: {
      javaResolvers: false,
      autoSwitch: false,
      skipFailed: false,
      preload: false,
      mvQuality: 720,
      playQuality: 128000,
      connectionRetries: 0
    }
  })
  async function play(t, changeTo) {
    assert.ok(t && t.id && t.source === 'BI')
    const before = await w.evaluate(async () => {
      const state = await window.light.initial()
      return { session: state.session, position: state.time }
    })
    if (changeTo) {
      await send({ type: 'settings', patch: { mvQuality: changeTo } })
      await send({ type: 'toggle' })
    } else assert.ok(!(await send({ type: 'play', ids: [t.id] })))
    let prior = 0,
      peak = 0
    for (let i = 0; i < 70; i++) {
      await w.waitForTimeout(320)
      const p = await w.evaluate(async () => {
        const s = await window.light.initial(),
          id = s.queue.find((q) => q.key === s.current)?.id
        const d = document.querySelector('#audio-system')?.dataset
        const v = document.querySelector('video')
        return {
          id,
          source: s.tracks[id]?.source,
          delivery: s.biliDelivery,
          limit: s.prefs.mvQuality,
          other: !!s.actualSource,
          session: s.session,
          playing: s.playing,
          failed: !!s.error,
          clock: Number(d?.clock),
          meters: Number(d?.session),
          peak: Number(d?.peak),
          frames: v?.getVideoPlaybackQuality?.().totalVideoFrames,
          width: v?.videoWidth,
          height: v?.videoHeight
        }
      })
      if (i === 69) console.log('pending decode', changeTo, p.limit, p.session, p.clock, p.frames)
      if (p.session === before.session) continue
      if (p.failed && !p.playing) throw Error('playback failed: ' + t.resourceId)
      if (p.meters !== p.session) continue
      assert.equal(p.id, t.id)
      assert.equal(p.source, 'BI')
      assert.equal(p.other, false)
      peak = Math.max(peak, p.peak || 0)
      if (
        p.playing &&
        !p.failed &&
        p.clock >= 2 + (changeTo ? before.position : 0) &&
        p.clock > prior + 0.08 &&
        peak > 0 &&
        (!t.video || (p.frames > 0 && p.width > 0 && p.height > 0))
      ) {
        console.log(
          'decoded',
          t.resourceId,
          JSON.stringify({
            seconds: p.clock,
            peak,
            frames: p.frames,
            width: p.width,
            height: p.height,
            limit: p.limit,
            delivery: p.delivery
          })
        )
        await send({ type: 'toggle' })
        if (t.video) {
          const expected = { 480: 32, 720: 64, 1080: 80, 2160: p.delivery?.transport === 'DASH' ? 120 : 80 }
          assert.equal(p.delivery?.requested, expected[p.limit])
          assert.ok(p.delivery.returned && p.delivery.sourceSize)
        } else assert.equal(p.delivery, undefined)
        return p
      }
      prior = p.clock
    }
    throw Error('decode timeout: ' + t.resourceId)
  }
  const errors = []
  const check = async (name, task) => {
    try {
      await task()
      console.log('PASS', name)
    } catch (e) {
      errors.push(name)
      console.log(
        'FAIL',
        name,
        e.name,
        String(e.message)
          .split('\n')[0]
          .replace(/https?:\S+/g, '')
          .slice(0, 96)
      )
    }
  }
  await check('direct links and layout', async () => {
    await w.keyboard.press('Escape')
    await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
    const input = w.locator('.lookup-field input')
    for (const [text, selector] of [
      ['au815861', '.bili-info dl'],
      ['https://www.bilibili.com/video/BV17x411w7KC?p=1', '.bili-preview input']
    ]) {
      console.log('checking direct link', selector)
      if (text.startsWith('https://')) {
        await w.keyboard.press('Alt+ArrowLeft')
        await input.waitFor({ state: 'visible' })
      }
      await input.fill(text)
      await input.press('Enter')
      await w.locator(selector).first().waitFor()
      await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().includes('index.html'))
          ?.setSize(920, 700)
      )
      await w.waitForTimeout(350)
      assert.ok(
        await w
          .locator('.bili-info')
          .first()
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
      )
    }
    const slider = w.locator('.bili-preview input')
    await slider.press('ArrowRight')
    assert.equal(await slider.inputValue(), '1')
  })
  await check(
    'audio',
    async () => await play((await discover('biliInfoId', '13598')).songs.find((t) => !t.video))
  )
  await check('legacy whole-video ID with aggregate duration', async () => {
    const r = await discover('biliInfoId', 'av170001')
    assert.equal(r.songs[0].resourceId, 'BV17x411w7KC')
    assert.equal(r.songs[0].duration, 2412)
    await play(r.songs[0])
  })
  await check('video', async () => {
    const r = await discover('partsId', 'BV17x411w7KC')
    assert.ok(r.songs.length > 1 && r.songs[0].artist && r.songs[0].cover)
    await play(r.songs[0])
  })
  await check('restored playlist track beyond the excerpt', async () => {
    const menu = await discover('playlistId', '10624')
    assert.ok(menu.songs.length > 3 && menu.songs.length === menu.total && !menu.bili?.partial)
    await play(menu.songs[3])
  })
  await check('HD, resolution changes and delivery stats', async () => {
    const video = (await discover('biliInfoId', 'BV1MU411S7iJ')).songs[0]
    const hd = await play(video)
    const sd = await play(video, 480)
    assert.equal(sd.delivery.transport, 'DASH')
    await send({ type: 'toggle' })
    await w.evaluate(() => {
      const v = document.querySelector('video')
      v.dataset.waits = '0'
      v.addEventListener('waiting', () => {
        v.dataset.waits = String(+v.dataset.waits + 1)
      })
    })
    const switchTo = async (limit, height, qn) => {
      const baseline = await w.evaluate(() => {
        const v = document.querySelector('video')
        return {
          src: v.currentSrc,
          time: v.currentTime,
          frames: v.getVideoPlaybackQuality().totalVideoFrames
        }
      })
      await send({ type: 'settings', patch: { mvQuality: limit } })
      let prior = baseline.time,
        peak = 0
      for (let i = 0; i < 60; i++) {
        await w.waitForTimeout(250)
        const r = await w.evaluate(async () => {
          const s = await window.light.initial(),
            v = document.querySelector('video')
          return {
            session: s.session,
            same: s.playing && !s.error && !v.paused,
            src: v.currentSrc,
            time: v.currentTime,
            width: v.videoWidth,
            height: v.videoHeight,
            frames: v.getVideoPlaybackQuality().totalVideoFrames,
            peak: Number(document.querySelector('#audio-system')?.dataset.peak),
            delivery: s.biliDelivery
          }
        })
        assert.equal(r.session, sd.session)
        assert.equal(r.src, baseline.src)
        assert.ok(r.same && r.time >= prior - 0.05, 'stream restarted or rewound')
        prior = r.time
        peak = Math.max(peak, r.peak || 0)
        if (r.height === height && r.frames > baseline.frames && r.delivery?.returned === qn && peak > 0) {
          assert.equal(r.delivery.requested, qn)
          console.log('in-place DASH', r.width, r.height, 'elapsed', r.time - baseline.time, 'peak', peak)
          return
        }
      }
      throw Error('no in-place change to ' + height)
    }
    await switchTo(360, 360, 16)
    await switchTo(480, 480, 32)
    assert.equal(
      await w.locator('video').first().getAttribute('data-waits'),
      '0',
      'buffering during DASH switch'
    )
    await send({ type: 'toggle' })
    const upper = await play(video, 1080)
    assert.equal(sd.limit, 480)
    assert.equal(upper.limit, 1080)
    assert.ok(hd.height > sd.height && upper.height >= hd.height)
    assert.ok(
      sd.clock >= hd.clock && upper.clock >= sd.clock,
      'clock did not continue after quality switch'
    )
    const trigger = w.locator('.video [aria-label="播放统计与循环"]')
    await trigger.click()
    const stats = w.locator('.video-stats')
    await stats.waitFor()
    for (const label of [
      '实际尺寸',
      '请求档位',
      '返回档位',
      '片源尺寸',
      upper.width + ' × ' + upper.height
    ])
      assert.ok((await stats.innerText()).includes(label), 'missing stats item ' + label)
    await w.keyboard.press('Escape')
    await stats.waitFor({ state: 'hidden' })
    assert.ok(await trigger.evaluate(el => document.activeElement === el))
    const highest = await play(video, 2160)
    assert.equal(highest.limit, 2160)
    assert.ok(highest.clock >= upper.clock && highest.height >= upper.height)
  })
  await check('DASH download, remux and local decode', async () => {
    const dir = mkdtempSync(join(profile, 'movies-'))
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    }, dir)
    await send({ type: 'chooseFolder' })
    await send({ type: 'defaultVideoFolder' })
    await send({
      type: 'settings',
      patch: { mvDownloadQuality: 480, downloadLyrics: false, downloadSwitch: false }
    })
    assert.equal(
      await w.evaluate(async () => (await window.light.initial()).downloadDestination),
      basename(dir)
    )
    const t = (await discover('biliInfoId', 'BV1MU411S7iJ')).songs[0]
    await send({ type: 'download', id: t.id })
    let job
    for (let i = 0; i < 120; i++) {
      await w.waitForTimeout(500)
      job = await w.evaluate(
        async (id) => (await window.light.initial()).jobs.find((j) => (j.trackId || j.id) === id),
        t.id
      )
      if (job && !job.busy && ['已完成', '失败', '已跳过'].includes(job.state)) break
    }
    assert.equal(job?.state, '已完成', String(job?.state) + ' ' + String(job?.error))
    assert.equal(job.actualQuality, 'MP4 · 480p')
    const files = readdirSync(dir, { recursive: true }).filter((x) => x.endsWith('.mp4'))
    assert.equal(files.length, 1)
    await w.evaluate(() => {
      const input = document.createElement('input')
      input.type = 'file'
      input.id = 'merged-test'
      input.hidden = true
      document.body.append(input)
    })
    const input = w.locator('#merged-test')
    await input.setInputFiles(join(dir, files[0]))
    const decoded = await input.evaluate(async (el) => {
      const url = URL.createObjectURL(el.files[0])
      const v = document.createElement('video'),
        ctx = new AudioContext()
      try {
        v.src = url
        const analyser = ctx.createAnalyser()
        ctx.createMediaElementSource(v).connect(analyser)
        await ctx.resume()
        await v.play()
        const samples = new Float32Array(2048)
        for (let i = 0; i < 70; i++) {
          await new Promise((resolve) => setTimeout(resolve, 100))
          analyser.getFloatTimeDomainData(samples)
          if (
            v.currentTime > 1 &&
            v.getVideoPlaybackQuality().totalVideoFrames > 0 &&
            Math.max(...samples) > 0
          )
            return {
              height: v.videoHeight,
              width: v.videoWidth,
              duration: v.duration,
              peak: Math.max(...samples)
            }
        }
      } finally {
        v.pause()
        URL.revokeObjectURL(url)
        await ctx.close()
        el.remove()
      }
    })
    assert.ok(decoded && decoded.height === 480 && Math.abs(decoded.duration - t.duration) < 2)
    console.log('merged MP4', job.bytes, decoded)
  })
  await check('charts', async () => {
    const ranks = await discover('rank', '')
    assert.ok(ranks.items.length)
    for (const n of ['1_', '2_']) {
      const t = ranks.items.find((t) => t.id.startsWith(n))
      const r = await discover('rankId', t.id)
      assert.ok(r.bili.chart.length > 0 && r.songs.length === 0)
      console.log('chart', t.id, r.bili.chart.length, r.items.length)
    }
  })
  await check('folder', async () => {
    const one = await discover('playlistId', 'ml1052622027')
    const two = await discover('playlistId', 'ml1052622027', 2)
    assert.ok(one.more && one.songs.length && two.songs.length && !two.more)
    console.log('folder pages', one.songs.length, two.songs.length)
  })
  assert.deepEqual(errors, [])
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}

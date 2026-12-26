// Opt-in only. No posts or account changes. Real network, media and local decode.
// node tests/live/bili-details.mjs [--login]
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readdirSync, statSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'
import { showAccountQr } from './account-qr.mjs'

const signed = process.argv.includes('--login')
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-bi-details-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const args = [resolve('.'), '--mute-audio']
const phase = (page) =>
  page.evaluate(
    async () =>
      (await window.light.sourceAccount({ op: 'status' })).accounts.find((a) => a.source === 'BI')?.phase
  )
async function login() {
  const app = await electron.launch({ args, env: { ...env, LIGHTMUSIC_TEST_WINDOWS: 'visible' } })
  try {
    const page = await app.firstWindow()
    await page.waitForSelector('main')
    await showAccountQr(app, page, 'BI')
    console.log('Confirm the official QR on your phone')
    await page.waitForFunction(
      async () =>
        (await window.light.sourceAccount({ op: 'status' })).accounts.some(
          (a) => a.source === 'BI' && a.phase === 'active'
        ),
      null,
      { polling: 1200, timeout: 295000 }
    )
  } finally {
    await app.close()
  }
}
let app,
  page,
  step = 'launch'
const send = (cmd) => page.evaluate((c) => window.light.send(c), cmd)
const failures = []
const log = (...parts) => console.log(signed ? 'signed' : 'guest', ...parts)
const assertAccount = async () => assert.equal(await phase(page), signed ? 'active' : 'guest')
async function check(label, run) {
  step = label
  try {
    await assertAccount()
    await run()
    await assertAccount()
    log('PASS', label)
  } catch (error) {
    if (error.message.includes('Local decode failed at '))
      log(error.message.split('Local decode failed at ').at(-1).split('\n')[0])
    failures.push(label)
    log('FAIL', label, error.name, error.stack?.match(/bili-details.mjs:(\d+)/)?.[1] || '')
  }
}

async function decode(file, video) {
  await page.evaluate(() => {
    const input = document.createElement('input')
    input.type = 'file'
    input.id = 'decode-bi'
    input.hidden = true
    document.body.append(input)
  })
  const input = page.locator('#decode-bi')
  await input.setInputFiles(file)
  return input.evaluate(async (el, video) => {
    const url = URL.createObjectURL(el.files[0])
    const media = document.createElement(video ? 'video' : 'audio')
    const ctx = new AudioContext()
    try {
      media.src = url
      const analyser = ctx.createAnalyser()
      // Pull decoded samples through a silent output even when the test
      // window is hidden. Measure before muting, never change system volume.
      const sink = ctx.createGain()
      sink.gain.value = 0
      ctx.createMediaElementSource(media).connect(analyser).connect(sink).connect(ctx.destination)
      await ctx.resume()
      await media.play()
      const samples = new Float32Array(2048)
      let audible = false
      for (let i = 0; i < 60; i++) {
        await new Promise((resolve) => setTimeout(resolve, 100))
        analyser.getFloatTimeDomainData(samples)
        audible ||= samples.some((value) => Math.abs(value) > 0.000001)
        if (
          media.currentTime > 1 &&
          audible &&
          (!video ||
            (media.videoWidth > 0 &&
              media.videoHeight > 0 &&
              media.getVideoPlaybackQuality().totalVideoFrames > 0))
        )
          return media.duration
      }
      throw Error(
        'Local decode failed at ' +
          media.currentTime.toFixed(2) +
          's, audio=' +
          audible +
          ', ready=' +
          media.readyState +
          ', context=' +
          ctx.state
      )
    } finally {
      media.pause()
      media.removeAttribute('src')
      media.load()
      el.remove()
      URL.revokeObjectURL(url)
      await ctx.close()
    }
  }, video)
}
async function run() {
  if (signed) await login()
  app = await electron.launch({ args, env })
  page = await app.firstWindow()
  page.setDefaultTimeout(18000)
  page.on('pageerror', () => failures.push('renderer error'))
  await page.waitForSelector('main')
  step = 'account'
  if (signed)
    await page.waitForFunction(
      async () =>
        (await window.light.sourceAccount({ op: 'status' })).accounts.some(
          (a) => a.source === 'BI' && a.phase === 'active'
        ),
      null,
      { polling: 500 }
    )
  await assertAccount()
  log('verified', await phase(page))
  // Count only API categories on the isolated Electron session. Never inspect
  // headers, request parameters, response bodies or account identifiers.
  await app.evaluate(({ session }) => {
    const proto = Object.getPrototypeOf(session.defaultSession)
    const original = proto.fetch
    const hits = (globalThis.biRequests = {})
    const routes = {
      '/x/web-interface/view/detail': 'detail',
      '/x/web-interface/view': 'view',
      '/x/v2/reply/wbi/main': 'comments',
      '/x/player/wbi/playurl': 'video',
      '/audio/music-service-c/web/song/info': 'audio',
      '/audio/music-service-c/web/url': 'stream'
    }
    proto.fetch = async function (url, init) {
      const response = await original.call(this, url, init)
      if (
        this !== session.defaultSession &&
        init?.credentials === 'include' &&
        typeof url === 'string' &&
        response.ok
      ) {
        const u = new URL(url)
        const key = routes[u.pathname]
        if (key && ['api.bilibili.com', 'www.bilibili.com'].includes(u.hostname))
          hits[key] = (hits[key] || 0) + 1
      }
      return response
    }
  })
  const folder = mkdtempDisposableSync(join(profile.path, 'downloads-'))
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, folder.path)
  await send({ type: 'chooseFolder' })
  await send({ type: 'defaultVideoFolder' })
  assert.equal(
    await page.evaluate(async () => (await window.light.initial()).downloadDestination),
    basename(folder.path)
  )
  await send({
    type: 'settings',
    patch: {
      language: 'zh',
      autoCheckUpdates: false,
      javaResolvers: false,
      autoSwitch: false,
      downloadSwitch: false,
      skipFailed: false,
      preload: false,
      autoResume: false,
      suggest: false,
      hotSearch: false,
      onlineLyrics: false,
      mvQuality: 480,
      mvDownloadQuality: 480,
      playQuality: 128000,
      connectionRetries: 0,
      downloadLyrics: false,
      backgroundThrottling: false
    }
  })
  const modal = page.locator('.bili-details-dialog')
  const button = (name) => modal.getByRole('button', { name, exact: true })
  const close = async () => {
    if (await modal.count()) await page.evaluate(() => window.light.closeBiliDetails())
    await modal.waitFor({ state: 'detached' })
  }
  const open = async (id) => {
    await close()
    assert.equal(await page.evaluate((term) => window.light.openBiliDetails(term), id), true)
    await modal.locator('.bili-window-hero,[role="alert"]').first().waitFor()
    assert.equal(await modal.getByRole('alert').count(), 0)
    assert.equal(await modal.count(), 1)
    assert.ok((await modal.locator('h1').innerText()).trim())
    await modal.locator('.bili-info').waitFor()
    assert.equal(await modal.getAttribute('data-source'), 'BI')
  }
  const clicked = async (name) => button(name).click()
  // Sine wave, computer fan (P2) and rain. Keep the system volume unchanged.
  const samples = [
    ['video', 'BV1Jr421W7Xq', 61, true],
    ['part', 'BV1QK4y1e7uZ_p2', 97, true],
    ['audio', '2711452', 5112, false]
  ]
  await check('collection', async () => {
    await open('BV1rx4y1a7Ar')
    const entries = await page.evaluate(async () =>
      (await window.light.discover('biliInfoId', 'BV1rx4y1a7Ar', 1, 'BI')).bili.episodes.map((e) => e.id)
    )
    await modal.locator('.bili-episodes summary').click()
    const buttons = modal.locator('.bili-episode-title')
    assert.equal(await buttons.count(), entries.length)
    const target = entries.findIndex((id) => id !== 'BV1rx4y1a7Ar')
    assert.ok(entries.length > 1 && target >= 0)
    const first = await modal.locator('h1').innerText()
    await buttons.nth(target).click()
    await page.waitForFunction((title) => {
      const h = document.querySelector('.bili-details-dialog h1')
      return h && h.innerText !== title
    }, first)
    const expected = await page.evaluate(
      async (id) => (await window.light.discover('biliInfoId', id, 1, 'BI')).songs[0].title,
      entries[target]
    )
    await modal.getByRole('heading', { name: expected, exact: true }).waitFor()
    assert.equal(await modal.count(), 1)
    log('collection entries', entries.length)
  })
  for (const [kind, id, seconds, video] of samples) {
    let track
    await check(kind + ' details', async () => {
      await open(id)
      assert.ok((await modal.getAttribute('aria-label')).startsWith(video ? '视频详情' : '音频详情'))
      if (kind === 'part') assert.match(await modal.locator('h1').innerText(), /^P2\b/)
      const data = await page.evaluate(async (term) => {
        const r = await window.light.discover('biliInfoId', term, 1, 'BI')
        const v = r.songs[0]
        return (
          v && {
            id: v.id,
            source: v.source,
            video: !!v.video,
            duration: v.duration,
            resourceId: v.resourceId,
            title: v.title
          }
        )
      }, id)
      assert.equal(data.source, 'BI')
      assert.equal(data.video, video)
      assert.equal(data.title, await modal.locator('h1').innerText())
      assert.equal(data.duration, seconds)
      if (kind === 'part') {
        const parts = await page.evaluate(
          async (parent) =>
            (await window.light.discover('partsId', parent, 1, 'BI')).songs.map((t) => t.resourceId),
          id.split('_')[0]
        )
        assert.ok(parts.length >= 2)
        assert.equal(data.resourceId, parts[1])
        assert.match(data.resourceId, /^BV\w+_p2_[1-9]\d*$/)
      } else assert.equal(data.resourceId, id)
      track = data.id
    })
    await check(kind + ' comments', async () => {
      await clicked('评论')
      const body = modal.locator('.comment-embedded .body')
      await modal.locator('.comment-embedded .body[aria-busy="false"]').waitFor()
      const count = await body.locator('.comment-row').count()
      log(kind, 'comment rows', count, 'retry', await body.getByRole('button', { name: '重试' }).count())
      assert.ok(count > 0)
      await page.keyboard.press('Escape')
      await modal.locator('.comment-embedded').waitFor({ state: 'detached' })
      await modal.locator('.bili-info').waitFor()
    })
    await check(kind + ' playback', async () => {
      assert.ok(track)
      const session = await page.evaluate(async () => (await window.light.initial()).session)
      await clicked('立即播放')
      await modal.waitFor({ state: 'detached' })
      let prev = 0,
        peak = 0
      for (let i = 0; i < 70; i++) {
        await page.waitForTimeout(320)
        const p = await page.evaluate(async () => {
          const s = await window.light.initial(),
            id = s.queue.find((q) => q.key === s.current)?.id
          const meter = document.querySelector('#audio-system')?.dataset
          const v = document.querySelector('video')
          return {
            id,
            source: s.tracks[id]?.source,
            other: !!s.actualSource,
            session: s.session,
            playing: s.playing,
            error: !!s.error,
            clock: Number(meter?.clock),
            meters: Number(meter?.session),
            peak: Number(meter?.peak),
            frames: v?.getVideoPlaybackQuality().totalVideoFrames,
            width: v?.videoWidth,
            height: v?.videoHeight
          }
        })
        if (p.session === session) continue
        if (p.error && !p.playing) throw Error('player')
        if (p.session !== p.meters) continue
        assert.equal(p.source, 'BI')
        assert.equal(p.id, track)
        assert.equal(p.other, false)
        peak = Math.max(peak, p.peak || 0)
        if (
          p.playing &&
          !p.error &&
          p.clock > 2 &&
          p.clock > prev + 0.08 &&
          peak > 0 &&
          (!video || (p.frames > 0 && p.width > 0 && p.height > 0))
        ) {
          log(kind, 'clock', p.clock.toFixed(2), 'peak', peak.toFixed(4), 'frames', p.frames || 0)
          await send({ type: 'toggle' })
          return
        }
        prev = p.clock
      }
      throw Error('decode')
    })
    await check(kind + ' download', async () => {
      assert.ok(track)
      if (await page.evaluate(async () => (await window.light.initial()).playing))
        await send({ type: 'toggle' })
      await open(id)
      const before = new Set(readdirSync(folder.path, { recursive: true }))
      assert.equal(await button('下载').count(), 1)
      await clicked('下载')
      let job
      for (let i = 0; i < 180; i++) {
        await page.waitForTimeout(500)
        job = await page.evaluate(async (id) => {
          const j = (await window.light.initial()).jobs.find((j) => (j.trackId || j.id) === id)
          return (
            j && { busy: j.busy, state: j.state, issue: j.issue, source: j.actualSource, bytes: j.bytes }
          )
        }, track)
        if (job && !job.busy && ['已完成', '失败', '已跳过'].includes(job.state)) break
      }
      log(kind, 'job', job?.state, job?.issue, job?.source, job?.bytes)
      assert.equal(job?.state, '已完成')
      assert.equal(job.source, 'BI')
      const files = readdirSync(folder.path, { recursive: true }).filter(
        (x) => !before.has(x) && /\.(mp4|aac|m4a|flac|mp3|ogg|wav)$/i.test(x)
      )
      assert.equal(files.length, 1)
      const path = join(folder.path, files[0])
      assert.ok(statSync(path).size > 0)
      const duration = await decode(path, video)
      log(kind, 'local decode', duration)
      assert.ok(Math.abs(duration - seconds) <= 2)
    })
  }
  await close()
  step = 'account transport'
  const requests = await app.evaluate(() => globalThis.biRequests)
  log('account API counts', JSON.stringify(requests))
  for (const key of ['detail', 'view', 'comments', 'video', 'audio', 'stream'])
    assert.equal(!!requests[key], signed)
}
try {
  await run()
} catch (error) {
  failures.push(step)
  log('FAIL', step, error.name, error.stack?.match(/bili-details.mjs:(\d+)/)?.[1] || '')
} finally {
  try {
    await app?.close()
  } finally {
    profile.remove()
  }
}
log('failures', failures)
if (failures.length) process.exitCode = 1

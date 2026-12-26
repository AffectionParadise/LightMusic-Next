// Opt-in. Non-musical signals and a cat sound, no account or substitute URL.
// Full-scale tone: never launch without --mute-audio. Never export the recording.
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, mkdirSync, readdirSync, writeFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseFile } from 'music-metadata'
import assert from 'node:assert/strict'

const video = process.argv[2] === 'BI'
const source = process.argv[2]
assert.ok(['BI', 'ME', 'KG', 'NC'].includes(source), 'choose BI, ME, KG or NC')
const calibrationId = '703874370'
const toneId = '559193200'
const sound = '11574363'
const bvid = 'BV1Jr421W7Xq'
async function kugouPermission(purpose) {
  const { createServer } = await import('vite')
  const dev = await createServer({
    configFile: false,
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true }
  })
  try {
    const { requireSource } = await dev.ssrLoadModule('/src/services/sources/registry.ts')
    const { kgTracker } = await dev.ssrLoadModule('/src/services/media/mediaRequests.ts')
    const { checkAudioAccess } = await dev.ssrLoadModule('/src/services/media/mediaPolicy.ts')
    const songs = await requireSource('KG').search('正弦波', 1, AbortSignal.timeout(12000))
    const t = songs.find((t) => String(t.remote?.id) === calibrationId)
    assert.ok(t && !t.restricted && !t.noDownload)
    assert.equal(t.title, '1KHZ正弦波 0dB')
    assert.equal(t.album, '发烧测试音响CD')
    assert.equal(t.duration, 64)
    const { kgMixId, releaseId, hash } = t.remote
    assert.equal(String(kgMixId), calibrationId)
    const r = await kgTracker(
      hash,
      128000,
      AbortSignal.timeout(9000),
      { mix: kgMixId, album: releaseId },
      purpose
    )
    checkAudioAccess(purpose, r)
    assert.equal(Number(r.status), 1)
    assert.equal(Number(r.priv_status), 1)
    assert.ok(r.url?.length && r.hash?.toLowerCase() === hash.toLowerCase())
    assert.equal(Number(r.timeLength), 64)
    assert.ok(Number(r.fileSize) > 0)
    console.log(
      'KG',
      calibrationId,
      purpose,
      'status',
      r.status,
      'privilege',
      r.priv_status,
      'bytes',
      r.fileSize
    )
    return { title: t.title, duration: t.duration, hash }
  } finally {
    await dev.close()
  }
}
async function permission(purpose) {
  if (source === 'KG') return kugouPermission(purpose)
  if (source === 'NC') {
    const query = encodeURIComponent(JSON.stringify([{ id: Number(toneId) }]))
    const response = await fetch('https://music.163.com/api/v3/song/detail?c=' + query, {
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(10000)
    })
    assert.equal(response.status, 200)
    const reply = await response.json()
    assert.equal(reply.code, 200)
    const [d] = reply.songs
    const [p] = reply.privileges
    assert.equal(String(d.id), toneId)
    assert.equal(d.name, '1000 Hz')
    assert.equal(d.al.name, 'Audio Tools')
    assert.equal(d.dt, 11075)
    assert.equal(p.id, d.id)
    assert.equal(p.st, 0)
    assert.equal(p.fee, 0)
    assert.ok(p.pl >= 128000 && p.dl >= 320000)
    console.log('NC', toneId, purpose, 'play', p.pl, 'download', p.dl)
    // Some masters have standard and higher MP3, with no exhigh file.
    assert.equal(d.l.br, 128000)
    const expected = d.h?.br ?? d.m?.br
    assert.ok(expected === 320000 || expected === 192000)
    return { title: d.name, duration: d.dt / 1000, expected }
  }
  if (!video) {
    const response = await fetch('https://www.missevan.com/sound/getsound?soundid=' + sound, {
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(10000)
    })
    assert.equal(response.status, 200)
    const reply = await response.json()
    const d = reply.info.sound
    assert.equal(String(d.id), sound)
    assert.equal(d.soundstr, '猫叫')
    assert.match(d.intro, /是小奶猫/)
    assert.equal(Number(d.duration), 3768)
    assert.equal(Number(d.download), 1)
    console.log('ME', sound, 'permission', d.download, 'ms', d.duration)
    return { title: d.soundstr, duration: 3.768 }
  }
  const response = await fetch('https://api.bilibili.com/x/web-interface/view?bvid=' + bvid, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(10000)
  })
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.equal(result.code, 0)
  const d = result.data
  assert.equal(d.bvid, bvid)
  assert.equal(d.copyright, 1)
  assert.equal(d.pages.length, 1)
  assert.match(d.desc, /1000Hz正弦波信号/)
  assert.match(d.title, /1000Hz测试音频/)
  assert.equal(d.rights.download, 1)
  assert.equal(d.rights.pay, 0)
  assert.equal(d.duration, 61)
  console.log('BI', bvid, 'permission', d.rights.download, 'seconds', d.duration)
  return d
}

const info = await permission('play')
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-calibration-'))
const folder = join(profile.path, 'download')
mkdirSync(folder)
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
  volume: 0.01,
  output: 'browser',
  playQuality: source === 'NC' ? 320000 : 128000,
  downloadQuality: 128000,
  preferLossless: false,
  autoUpgrade: false,
  downloadAfter: 'none',
  reduce: true
}
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({ version: 1, folder, data: {}, lists: [], queue: [], prefs })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const start = () => electron.launch({ args: [resolve('.'), '--mute-audio'], env })
let app = await start()
try {
  // The official Missevan player is a separate WebContentsView. Observe
  // the result of the app's existing transport poll, never modify it.
  if (source === 'ME')
    await app.evaluate(({ app }) => {
      const observation = (globalThis.officialSignal = {
        started: false,
        ended: false,
        ticks: 0,
        position: 0,
        duration: 0
      })
      app.on('web-contents-created', (_e, wc) => {
        wc.on('media-started-playing', () => {
          if (wc.getURL() === 'https://www.missevan.com/sound/player?id=11574363')
            observation.started = true
        })
        const run = wc.executeJavaScript.bind(wc)
        wc.executeJavaScript = async (...args) => {
          const result = await run(...args)
          if (
            wc.getURL() === 'https://www.missevan.com/sound/player?id=11574363' &&
            args[0].includes('lm.me.transport')
          ) {
            if (result === 'ended') observation.ended = true
            else if (Array.isArray(result) && result[2] && result[0] > observation.position) {
              observation.ticks++
              observation.position = result[0]
              observation.duration = result[1]
            }
          }
          return result
        }
      })
    })
  const w = await app.firstWindow()
  await w.locator('main').waitFor()
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const read = () => w.evaluate(() => window.light.initial())
  const state = await read()
  for (const k of ['autoSwitch', 'downloadSwitch', 'javaResolvers', 'preload', 'diskCache', 'memoryReplay'])
    assert.equal(state.prefs[k], false)
  if (source === 'NC') {
    await w.getByRole('button', { name: '设置', exact: true }).first().click()
    for (const [page, key, target] of [
      ['playback', 'playQuality', 128000],
      ['downloads', 'downloadQuality', 320000]
    ]) {
      await w.locator('.pref-grid nav [data-page="' + page + '"]').click()
      const select = w.locator('[data-pref="' + key + '"]:visible select').first()
      assert.notEqual(await select.inputValue(), String(target))
      await select.selectOption(String(target))
      assert.equal((await read()).prefs[key], target)
    }
    assert.equal((await read()).prefs.playQuality, 128000)
  }
  if (video) {
    await w.getByRole('button', { name: '设置', exact: true }).first().click()
    for (const [page, key] of [
      ['playback', 'mvQuality'],
      ['downloads', 'mvDownloadQuality']
    ]) {
      await w.locator('.pref-grid nav [data-page="' + page + '"]').click()
      await w
        .locator('[data-pref="' + key + '"]:visible')
        .first()
        .getByRole('button', { name: '480p', exact: true })
        .click()
      assert.equal((await read()).prefs[key], 480)
    }
  }
  const page = video
    ? await w.evaluate((id) => window.light.discover('biliInfoId', id, 1, 'BI'), bvid)
    : source === 'KG'
      ? { songs: await w.evaluate(() => window.light.search('正弦波', 'KG', 1)) }
      : source === 'NC'
        ? { songs: await w.evaluate(() => window.light.search('1000Hz', 'NC', 1)) }
        : await w.evaluate(() => window.light.discover('programSearch', '猫叫', 1, 'ME'))
  const t = page.songs.find(
    (t) =>
      !!t.video === video &&
      t.resourceId === { BI: bvid, KG: calibrationId, NC: toneId, ME: sound }[source] &&
      t.source === source
  )
  assert.ok(t && !t.restricted && !t.noDownload, 'no eligible native entry')
  assert.equal(t.title, info.title)
  if (source === 'KG') assert.equal(t.album, '发烧测试音响CD')
  if (source === 'NC') assert.equal(t.album, 'Audio Tools')
  console.log('verified entry', t.duration)
  await w.evaluate(() => {
    const meter = (window.calibration = { ended: 0, duration: 0, frames: 0 })
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function (...args) {
      this.addEventListener(
        'ended',
        () => {
          meter.ended = this.currentTime
          meter.duration = this.duration
          meter.frames = this.getVideoPlaybackQuality?.().totalVideoFrames || 0
        },
        { once: true }
      )
      return play.apply(this, args)
    }
  })
  assert.ok(!(await send({ type: 'play', ids: [t.id] })))
  let peak = 0,
    clock = 0,
    ticks = 0,
    report,
    audioQuality,
    requested,
    returned
  for (let i = 0; i < 400; i++) {
    await w.waitForTimeout(250)
    const p = await w.evaluate(async () => {
      const s = await window.light.initial()
      const v = document.querySelector('video')
      const d = document.querySelector('#audio-system')?.dataset
      return {
        playing: s.playing,
        failed: !!s.error,
        other: s.actualSource,
        audioQuality: s.actualQuality,
        id: s.queue.find((q) => q.key === s.current)?.id,
        peak: Number(d?.peak),
        time: Number(d?.clock),
        request: s.biliDelivery?.requested,
        quality: s.biliDelivery?.returned,
        report: window.calibration,
        frames: v?.getVideoPlaybackQuality().totalVideoFrames
      }
    })
    assert.ok(!p.other || p.other === source)
    if (p.failed) throw Error('native playback failed')
    report = p.report
    if (report.ended) break
    if (
      source === 'ME' &&
      !p.playing &&
      ticks &&
      (await app.evaluate(() => globalThis.officialSignal.ended))
    )
      break
    if (p.playing) {
      assert.equal(p.id, t.id)
      if (p.time > clock) {
        clock = p.time
        ticks++
      }
      peak = Math.max(peak, p.peak || 0)
      if (p.audioQuality) audioQuality = p.audioQuality
      if (p.request) {
        requested = p.request
        returned = p.quality
      }
    }
    if (i % 40 === 8) console.log(source, 'playback', clock, ticks, p.frames, peak, requested, returned)
  }
  if (source === 'ME' && !report.ended) {
    const player = await app.evaluate(() => globalThis.officialSignal)
    console.log('ME official player', player)
    assert.ok(player.started && player.ended && player.ticks > 5 && ticks > 5)
    assert.ok(
      Math.abs(player.duration - info.duration) < 0.25 && Math.abs(player.position - player.duration) < 0.3
    )
  } else {
    console.log(source, 'end', report, clock, ticks, peak, requested, returned)
    if (source === 'NC') {
      console.log('NC playback quality', audioQuality)
      assert.match(audioQuality, /12[78-9] kbps/)
    }
    assert.ok(peak > 0 && ticks > (video ? 20 : 5))
    if (video) {
      assert.ok(report.frames > 0)
      assert.equal(requested, 32)
      assert.ok(returned > 0 && returned <= 32)
    }
    assert.ok(
      Math.abs(report.ended - report.duration) < 0.25 && Math.abs(report.ended - info.duration) < 1.1
    )
  }
  await send({ type: 'stop' })
  const fresh = await permission('download')
  if (source === 'KG') assert.ok(fresh.hash === info.hash)
  if (video) assert.equal(info.cid, fresh.cid)
  await send({ type: 'download', id: t.id })
  let job
  for (let i = 0; i < 120; i++) {
    await w.waitForTimeout(500)
    job = (await read()).jobs.find((j) => (j.trackId || j.id) === t.id)
    if (job && !job.busy && ['已完成', '失败', '已跳过'].includes(job.state)) break
  }
  console.log(source, 'download', job?.state, job?.actualQuality, job?.bytes, job?.total, job?.integrity)
  if (source === 'ME' && job?.state === '失败' && /受保护的分段音轨/.test(job.reason || job.error)) {
    assert.equal(job.bytes, 0)
    assert.equal(readdirSync(folder).length, 0)
    console.log('ME download unavailable: protected segments, zero files')
  } else {
    assert.equal(job?.state, '已完成')
    assert.equal(job.bytes, job.total)
    assert.equal(job.integrity, 'ok')
    const files = readdirSync(folder, { recursive: true }).filter((f) =>
      video ? f.endsWith('.mp4') : /\.(mp3|aac|ogg|m4a|flac|wav)$/i.test(f)
    )
    assert.equal(files.length, 1)
    const file = join(folder, files[0])
    const { format } = await parseFile(file, { duration: true })
    const size = statSync(file).size
    console.log(source, 'saved', size, format.duration, format.hasVideo, format.hasAudio)
    assert.ok(size > 0)
    if (source === 'NC') {
      console.log('NC requested, listed, file', job.requested, fresh.expected, format.bitrate)
      assert.equal(job.requested, 320000)
      assert.equal(job.actualSource, 'NC')
      assert.ok(Math.abs(format.bitrate - fresh.expected) < 3000)
    }
    if (video) {
      assert.ok(format.hasVideo && format.hasAudio)
      assert.equal(job.actualQuality, 'MP4 · 480p')
    }
    await w.evaluate(() => {
      const input = document.createElement('input')
      input.type = 'file'
      input.id = 'check-saved'
      input.hidden = true
      document.body.append(input)
    })
    const input = w.locator('#check-saved')
    await input.setInputFiles(file)
    const decoded = await input.evaluate(async (el, video) => {
      const url = URL.createObjectURL(el.files[0])
      const player = document.createElement(video ? 'video' : 'audio')
      const ctx = new AudioContext()
      const analyser = ctx.createAnalyser()
      ctx.createMediaElementSource(player).connect(analyser)
      try {
        player.src = url
        player.playbackRate = 2
        await ctx.resume()
        await player.play()
        let peak = 0
        const samples = new Float32Array(2048)
        for (let i = 0; i < 600 && !player.ended && !player.error; i++) {
          await new Promise((resolve) => setTimeout(resolve, 100))
          analyser.getFloatTimeDomainData(samples)
          peak = Math.max(peak, ...samples)
        }
        return {
          ended: player.ended,
          duration: player.currentTime,
          frames: player.getVideoPlaybackQuality?.().totalVideoFrames || 0,
          peak
        }
      } finally {
        player.pause()
        await ctx.close()
        URL.revokeObjectURL(url)
      }
    }, video)
    console.log(source, 'decoded', decoded)
    assert.ok(decoded.ended && decoded.peak > 0 && (!video || decoded.frames > 0))
    assert.ok(Math.abs(decoded.duration - (report.duration || info.duration)) < 0.4)
    if (video || source === 'NC') {
      await app.close()
      app = await start()
      const restarted = await app.firstWindow()
      await restarted.locator('main').waitFor()
      const restored = await restarted.evaluate(() => window.light.initial())
      if (video) {
        assert.equal(restored.prefs.mvQuality, 480)
        assert.equal(restored.prefs.mvDownloadQuality, 480)
        console.log('BI resolution limits retained')
      } else {
        assert.equal(restored.prefs.playQuality, 128000)
        assert.equal(restored.prefs.downloadQuality, 320000)
        console.log('NC independent preferences retained')
      }
    }
  }
} finally {
  await app.close()
}

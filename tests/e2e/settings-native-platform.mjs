// Opt-in. Non-musical signals and a cat sound, no account or substitute URL.
// Full-scale tone: never launch without --mute-audio. Never export the recording.
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, mkdirSync, readdirSync, writeFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseFile } from 'music-metadata'
import assert from 'node:assert/strict'

import { nativeSample } from '../helpers/native-samples.mjs'

const source = process.argv[2]
const { permission, video, playOnly, find, observeOfficial } = nativeSample(source)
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
  speed: source === 'QI' ? 2 : ['XM', 'LZ', 'MG', 'YY'].includes(source) ? 1.5 : 1,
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
verification: try {
  // The official Missevan player is a separate WebContentsView. Observe
  // the result of the app's existing transport poll, never modify it.
  await observeOfficial(app)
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
  const t = await find(w, info, { checkDownload: true })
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
  const beforePlay = await read()
  if (source === 'YY') {
    const limited = await send({ type: 'play', ids: [t.id] })
    assert.equal(limited, '音悦台没有符合当前画质上限的完整视频')
    const after = await read()
    assert.equal(after.current, beforePlay.current)
    assert.equal(after.playing, beforePlay.playing)
    assert.equal(readdirSync(folder).length, 0)
    await w.locator('.pref-grid nav [data-page="playback"]').click()
    await w
      .locator('[data-pref="mvQuality"]:visible')
      .first()
      .getByRole('button', { name: '1080p', exact: true })
      .click()
    const { prefs } = await read()
    assert.equal(prefs.mvQuality, 1080)
    assert.equal(prefs.mvDownloadQuality, 480)
    console.log('YY 480p no full video, playback unchanged, retry at 1080p')
  }
  const failure = await send({ type: 'play', ids: [t.id] })
  if (source === 'YY' && failure) {
    // A public catalogue row may outlive the CDN file. Do not count a
    // successful error-handling check as a playback or download result.
    assert.ok(
      ['音悦台视频地址已失效，原播放状态已保留', '来源证书验证失败，连接已停止'].includes(failure),
      'unexpected YY failure ' + String(failure).replace(/[^\u4e00-\u9fff，。]/gu, '').slice(0, 48)
    )
    const after = await read()
    assert.equal(after.current, beforePlay.current)
    assert.equal(after.playing, beforePlay.playing)
    assert.equal(readdirSync(folder).length, 0)
    await permission('download')
    console.log('YY blocked', failure, 'playback unchanged, no download requested')
    break verification
  }
  assert.ok(!failure, 'native playback request rejected')
  let peak = 0,
    clock = 0,
    ticks = 0,
    report,
    audioQuality,
    requested,
    returned
  // Keep the startup budget separate from the duration of the longer noise sample.
  const polls = Math.max(400, Math.ceil((info.duration / (video ? 1 : prefs.speed) + 15) * 4))
  for (let i = 0; i < polls; i++) {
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
    if (source === 'FS') assert.match(audioQuality, /12[6789] kbps/)
    if (source === 'NC') {
      console.log('NC playback quality', audioQuality)
      assert.match(audioQuality, /12[78-9] kbps/)
    }
    assert.ok(peak > 0 && ticks > (video ? 20 : 5))
    if (video) assert.ok(report.frames > 0)
    if (source === 'BI') {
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
  if (source === 'BI') assert.equal(info.cid, fresh.cid)
  if (playOnly) {
    assert.equal(readdirSync(folder).length, 0)
    console.log(source, 'no download requested, no grant')
  } else {
    await send({ type: 'download', id: t.id })
    let job
    for (let i = 0; i < 120; i++) {
      await w.waitForTimeout(500)
      job = (await read()).jobs.find((j) => (j.trackId || j.id) === t.id)
      if (job && !job.busy && ['已完成', '失败', '已跳过'].includes(job.state)) break
    }
    console.log(source, 'download', job?.state, job?.actualQuality, job?.bytes, job?.total, job?.integrity)
    if (source === 'QS' || source === 'QQ' || source === 'FS' || source === 'MG') {
      assert.equal(job?.state, '失败')
      assert.ok(/下载/.test(job.reason || job.error))
      assert.equal(job.bytes, 0)
      assert.equal(readdirSync(folder).length, 0)
      console.log(source, 'download denied, zero bytes and zero files')
    } else if (
      source === 'ME' &&
      job?.state === '失败' &&
      /受保护的分段音轨/.test(job.reason || job.error)
    ) {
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
  }
} finally {
  await app.close()
}

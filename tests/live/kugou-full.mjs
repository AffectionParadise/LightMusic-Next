import { _electron as electron } from 'playwright'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname, basename } from 'node:path'
import { createHash } from 'node:crypto'
import { parseFile } from 'music-metadata'
import assert from 'node:assert/strict'

const sample = process.argv[2] || 'song'
assert.ok(['song', 'book', 'mv'].includes(sample))
const root = realpathSync(tmpdir())
const profile = mkdtempSync(join(root, 'kg-full-'))
const media = join(profile, 'media')
mkdirSync(media)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
let step = 'launch'
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const state = () => w.evaluate(() => window.light.initial())
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
    const original = globalThis.fetch
    globalThis.kgAudit = []
    globalThis.kgTransfers = []
    globalThis.fetch = async (...args) => {
      const res = await original(...args)
      const url = new URL(res.url || args[0].url || args[0])
      if (url.hostname.endsWith('.kugou.com') || url.hostname === 'kgv.stream.tencentmusic.com') {
        if (url.pathname === '/v5/url') globalThis.kgAudit.push(url.searchParams.get('behavior'))
        else if (url.pathname === '/v1/get_video_privilege')
          globalThis.kgAudit.push(JSON.parse(args[1].body).behavior)
        else if (/^(audio|video|application\/octet-stream)/i.test(res.headers.get('content-type'))) {
          globalThis.kgAudit.push(res.status)
          const size = Number(res.headers.get('content-length'))
          if (
            res.status === 200 &&
            size > 1024 * 1024 &&
            size <= 32 * 1024 * 1024 &&
            globalThis.kgAudit.includes('download')
          ) {
            globalThis.kgTransfers.push(
              res
                .clone()
                .arrayBuffer()
                .then((data) => (data.byteLength === size ? Buffer.from(data) : null))
                .catch(() => null)
            )
          }
        }
      }
      return res
    }
  }, media)
  await send({ type: 'chooseFolder' })
  await send({ type: 'defaultVideoFolder' })
  await send({
    type: 'settings',
    patch: {
      playQuality: 128000,
      mvQuality: 480,
      downloadQuality: 128000,
      mvDownloadQuality: 480,
      downloadSwitch: false,
      autoSwitch: false,
      skipFailed: false,
      mode: 100,
      javaResolvers: false,
      diskCache: false,
      hotSearch: false,
      downloadLyrics: false,
      duplicate: 'rename',
      speed: 1
    }
  })
  assert.equal((await state()).downloadDestination, basename(media))
  step = 'catalogue'
  const track = await w.evaluate(async (sample) => {
    if (sample === 'song')
      return (await window.light.search('城南花已开', 'KG', 1)).find(
        (t) => String(t.resourceId) === '265053481'
      )
    if (sample === 'book') return (await window.light.discover('albumId', '73611840', 1, 'KG')).songs[0]
    return (await window.light.discover('songVideosId', '32155307', 1, 'KG')).songs.find(
      (t) => t.duration === 231
    )
  }, sample)
  console.log(sample, 'catalogue', track?.source, track?.duration, !!track?.restricted, !!track?.noDownload)
  assert.ok(track?.source === 'KG' && track.duration > 100 && !track.restricted && !track.noDownload)
  step = 'playback'
  await w.evaluate(() => {
    const play = HTMLMediaElement.prototype.play,
      seen = new WeakSet()
    window.kgPlayback = []
    HTMLMediaElement.prototype.play = function (...args) {
      if (!seen.has(this)) {
        seen.add(this)
        const a = { starts: 0, seeks: 0, seconds: 0, ended: false }
        window.kgPlayback.push(a)
        this.addEventListener('playing', () => {
          a.starts++
          a.rate = this.playbackRate
        })
        this.addEventListener('timeupdate', () => {
          a.seconds = Math.max(a.seconds, this.currentTime)
        })
        this.addEventListener('seeking', () => a.seeks++)
        this.addEventListener('error', () => {
          a.error = this.error?.code
        })
        this.addEventListener('ended', () => {
          a.ended = true
          a.duration = this.duration
          a.frames = this.webkitDecodedFrameCount
          a.audio = this.webkitAudioDecodedByteCount
          a.ranges = Array.from({ length: this.played.length }, (_, i) => [
            this.played.start(i),
            this.played.end(i)
          ])
        })
      }
      return play.apply(this, args)
    }
  })
  const now = Date.now()
  await send({ type: 'play', ids: [track.id], index: 0 })
  let played,
    next = 5000
  while (Date.now() - now < (track.duration + 45) * 1000) {
    await w.waitForTimeout(500)
    const rows = await w.evaluate(() => window.kgPlayback)
    played = rows.find((a) => a.ended && a.seconds > 100)
    if (played || rows.some((a) => a.error)) break
    if (Date.now() - now >= next) {
      const s = await state()
      console.log(
        sample,
        'progress',
        s.playing,
        !!s.error,
        rows.map((a) => Math.floor(a.seconds))
      )
      next += 30000
      if (next > 35000 && !rows.some((a) => a.seconds > 0)) break
    }
  }
  console.log(
    sample,
    'observed',
    await w.evaluate(() => window.kgPlayback),
    'elapsed',
    Math.round((Date.now() - now) / 1000)
  )
  assert.ok(played && !played.error && played.rate === 1 && Math.abs(played.duration - track.duration) < 2)
  assert.equal(played.seeks, 0)
  assert.ok(
    played.ranges.length === 1 && played.ranges[0][0] < 0.5 && played.ranges[0][1] >= played.duration - 0.5
  )
  assert.ok(Date.now() - now >= (track.duration - 2) * 1000)
  if (track.video) assert.ok(played.frames > 0)
  step = 'download'
  await send({ type: 'download', id: track.id })
  let job
  for (let i = 0; i < 180; i++) {
    await w.waitForTimeout(500)
    job = (await state()).jobs.find((j) => (j.trackId || j.id) === track.id)
    if (job && !job.busy && !['下载中', '等待中'].includes(job.state)) break
  }
  const http = await app.evaluate(() => globalThis.kgAudit)
  console.log(sample, job?.state, job?.issue, job?.actualSource, job?.total, [...new Set(http)])
  assert.equal(job?.state, '已完成')
  assert.ok(!job.actualSource || job.actualSource === 'KG')
  assert.equal(basename(job.fileName), job.fileName)
  step = 'integrity'
  const file = join(media, job.fileName)
  const bytes = readFileSync(file)
  console.log('file', bytes.length, 'digest', job.digest?.length)
  assert.ok(bytes.length > 0 && job.total === bytes.length)
  step = 'digest'
  // Compare the media payload before and after the tag writer. Earlier job
  // formats have no file digest. Newer ones also cover the rewritten tags.
  const transfers = await app.evaluate(async () => {
    const files = (await Promise.all(globalThis.kgTransfers)).filter(Boolean)
    return files.map((bytes) => {
      const id3 = bytes.toString('ascii', 0, 3) === 'ID3'
      const start = id3 ? 10 + bytes.subarray(6, 10).reduce((n, b) => n * 128 + b, 0) : 0
      const end =
        bytes.toString('ascii', bytes.length - 128, bytes.length - 125) === 'TAG'
          ? bytes.length - 128
          : bytes.length
      return process
        .getBuiltinModule('node:crypto')
        .createHash('sha256')
        .update(bytes.subarray(start, end))
        .digest('hex')
    })
  })
  const start =
    bytes.toString('ascii', 0, 3) === 'ID3'
      ? 10 + bytes.subarray(6, 10).reduce((n, b) => n * 128 + b, 0)
      : 0
  const end =
    bytes.toString('ascii', bytes.length - 128, bytes.length - 125) === 'TAG'
      ? bytes.length - 128
      : bytes.length
  assert.ok(transfers.includes(createHash('sha256').update(bytes.subarray(start, end)).digest('hex')))
  if ('digest' in job) assert.ok(createHash('sha256').update(bytes).digest('hex') === job.digest)
  step = 'duration'
  const { format, common } = await parseFile(file, { duration: true })
  console.log(
    'duration',
    format.duration,
    'tags',
    common.title === track.title,
    common.artist === track.artist,
    'warning',
    !!job.tagWarning
  )
  assert.ok(Math.abs(format.duration - track.duration) < 2)
  if (!track.video) {
    step = 'tags'
    assert.ok(common.title === track.title && (!track.artist || common.artist === track.artist))
    step = 'requests'
    assert.ok(http.includes('play') && http.includes('download'))
  }
  console.log('PASS', sample, job.format, bytes.length, format.duration, 'SHA-256')
} catch (error) {
  console.log('FAIL', sample, step, error.name, error.code || '')
  process.exitCode = 1
} finally {
  await app?.close()
  if (dirname(realpathSync(profile)) === root && basename(profile).startsWith('kg-full-'))
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}

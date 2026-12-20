// Real, muted 1x playback followed by a separate app download. Use an isolated
// profile, no resolver or automatic source switch. Never print addresses or files.
import { _electron as electron } from 'playwright'
import { createReadStream, mkdirSync, mkdtempSync, readFileSync, rmSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname, basename } from 'node:path'
import { createHash } from 'node:crypto'
import { parseFile } from 'music-metadata'
import assert from 'node:assert/strict'

const sample = process.argv[2]
assert.ok(['song', 'album', 'mv', 'unavailable'].includes(sample))
const root = realpathSync(tmpdir())
const profile = mkdtempSync(join(root, 'qi-full-'))
const media = join(profile, 'media')
mkdirSync(media)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
let step = 'launch'
let failures = 0

try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const send = (command) => w.evaluate((c) => window.light.send(c), command)
  const state = () => w.evaluate(() => window.light.initial())
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
    const read = globalThis.fetch
    globalThis.qiAudit = []
    globalThis.fetch = async (...args) => {
      const res = await read(...args)
      const url = new URL(res.url || args[0].url || args[0])
      if (
        url.hostname === 'music.91q.com' &&
        ['/v1/song/tracklink', '/v1/video/info'].includes(url.pathname)
      ) {
        const id = url.searchParams.get('TSID') || url.searchParams.get('assetCode')
        if (/^[TV]\d+$/.test(id)) globalThis.qiAudit.push(id)
      } else if (url.hostname === 'video01.dmhmusic.com' && url.pathname.endsWith('.ts') && res.ok)
        globalThis.qiAudit.push('segment')
      else if (url.hostname === 'audio04.dmhmusic.com' && res.ok) globalThis.qiAudit.push('audio')
      return res
    }
  }, media)
  await send({ type: 'chooseFolder' })
  await send({ type: 'defaultVideoFolder' })
  await send({
    type: 'settings',
    patch: {
      playQuality: 128000,
      downloadQuality: 128000,
      mvQuality: 720,
      mvDownloadQuality: 720,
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
  if (sample === 'unavailable') {
    for (const id of ['V10000010756', 'V10000009971']) {
      const rows = await w.evaluate((id) => window.light.search(id, 'QI', 1), id)
      assert.equal(rows.length, 1)
      const [t] = rows
      assert.equal(t.resourceId, id)
      assert.ok(t.source === 'QI' && t.video && t.artist && t.title && t.duration === 0)
      assert.ok(t.restricted && t.noDownload)
      console.log('PASS', id, 'listed, unavailable for playback and download')
    }
    assert.equal((await state()).jobs.length, 0)
  }
  const tracks = await w.evaluate(async (sample) => {
    if (sample === 'unavailable') return []
    if (sample === 'album') return (await window.light.discover('albumId', 'P10004480978', 1, 'QI')).songs
    const id = sample === 'mv' ? 'V10000010699' : 'T10065419896'
    return (await window.light.search(id, 'QI', 1)).filter((t) => t.resourceId === id)
  }, sample)
  if (sample === 'album') {
    assert.deepEqual(
      tracks.map((t) => t.resourceId),
      ['T10065707236', 'T10065707237']
    )
    assert.ok(tracks.every((t) => t.releaseId === 'P10004480978'))
  } else assert.equal(tracks.length, sample === 'unavailable' ? 0 : 1)
  assert.equal(new Set(tracks.map((t) => t.resourceId)).size, tracks.length)
  console.log(sample, 'tracks', tracks.length)
  await w.evaluate(() => {
    const play = HTMLMediaElement.prototype.play
    const observed = new WeakSet()
    window.qiObservations = []
    HTMLMediaElement.prototype.play = function (...args) {
      if (!observed.has(this)) {
        observed.add(this)
        let entry
        this.addEventListener('playing', () => {
          if (!entry || entry.ended) {
            entry = { rate: this.playbackRate, seeks: 0, seconds: 0, ended: false }
            window.qiObservations.push(entry)
          }
        })
        this.addEventListener('seeking', () => {
          if (entry && !entry.ended) entry.seeks++
        })
        this.addEventListener('timeupdate', () => {
          if (entry && !entry.ended) entry.seconds = Math.max(entry.seconds, this.currentTime)
        })
        this.addEventListener('error', () => {
          if (entry) entry.error = this.error?.code
        })
        this.addEventListener('ended', () => {
          if (!entry) return
          entry.ended = true
          entry.duration = this.duration
          entry.frames = this.webkitDecodedFrameCount
          entry.audio = this.webkitAudioDecodedByteCount
          entry.ranges = Array.from({ length: this.played.length }, (_, i) => [
            this.played.start(i),
            this.played.end(i)
          ])
        })
      }
      return play.apply(this, args)
    }
  })
  const reset = () =>
    app.evaluate(() => {
      globalThis.qiAudit = []
    })
  async function audit(t) {
    const rows = await app.evaluate(() => globalThis.qiAudit)
    const count = rows.filter((x) => x === (t.video ? 'segment' : 'audio')).length
    console.log(
      t.resourceId,
      step,
      'requests',
      rows.filter((x) => x === t.resourceId).length,
      'media',
      count
    )
    assert.ok(rows.includes(t.resourceId) && count > 0)
    assert.ok(rows.every((x) => x === t.resourceId || x === 'segment' || x === 'audio'))
  }
  async function listen(t) {
    const start = Date.now()
    const n = await w.evaluate(() => window.qiObservations.length)
    await send({ type: 'play', ids: [t.id], index: 0 })
    let observed,
      progress = 30000
    while (Date.now() - start < (t.duration + 45) * 1000) {
      await w.waitForTimeout(500)
      observed = await w.evaluate((n) => window.qiObservations[n], n)
      if (observed?.ended || observed?.error) break
      if (Date.now() - start > progress) {
        console.log(t.resourceId, 'playing', Math.floor(observed?.seconds || 0))
        if (!observed?.seconds) break
        progress += 60000
      }
    }
    console.log(t.resourceId, 'observed', JSON.stringify(observed))
    assert.ok(observed?.ended && !observed.error && observed.rate === 1 && observed.seeks === 0)
    assert.ok(Math.abs(observed.duration - t.duration) < 2 && Date.now() - start >= (t.duration - 2) * 1000)
    const { ranges } = observed
    assert.ok(ranges.length === 1 && ranges[0][0] < 0.5 && ranges[0][1] >= observed.duration - 0.5)
    assert.ok(observed.audio > 0)
    if (t.video) assert.ok(observed.frames > 0)
    await audit(t)
  }
  // GStreamer can put moov at the end. The tag reader does not always expose
  // the duration, so reopen the actual saved file in Chromium's demuxer.
  async function inspectVideo(file) {
    const picker = await w.evaluateHandle(() => {
      const input = document.createElement('input')
      input.type = 'file'
      input.hidden = true
      document.body.append(input)
      return input
    })
    try {
      await picker.setInputFiles(file)
      return await picker.evaluate(async (input) => {
        const url = URL.createObjectURL(input.files[0])
        const movie = document.createElement('video')
        movie.preload = 'metadata'
        try {
          await new Promise((done, fail) => {
            const timer = setTimeout(() => fail(Error('movie metadata')), 10000)
            movie.onloadedmetadata = () => {
              clearTimeout(timer)
              done()
            }
            movie.onerror = () => {
              clearTimeout(timer)
              fail(Error('media'))
            }
            movie.src = url
          })
          return { duration: movie.duration, width: movie.videoWidth, height: movie.videoHeight }
        } finally {
          movie.removeAttribute('src')
          movie.load()
          URL.revokeObjectURL(url)
        }
      })
    } finally {
      await picker.evaluate((input) => input.remove())
      await picker.dispose()
    }
  }
  async function download(t) {
    assert.ok(!t.noDownload)
    await send({ type: 'download', id: t.id })
    let job
    for (let i = 0; i < 180; i++) {
      await w.waitForTimeout(500)
      job = (await state()).jobs.find((j) => (j.trackId || j.id) === t.id)
      if (job && !job.busy && !['下载中', '等待中'].includes(job.state)) break
    }
    console.log(t.resourceId, job?.state, job?.actualSource, job?.total, job?.integrity)
    assert.equal(job?.state, '已完成')
    assert.equal(job.actualSource, 'QI')
    assert.equal(basename(job.fileName), job.fileName)
    const file = realpathSync(join(media, job.fileName))
    assert.equal(dirname(file), realpathSync(media))
    const bytes = readFileSync(file)
    assert.ok(bytes.length > 0 && job.total === bytes.length)
    const digest = createHash('sha256').update(bytes).digest('hex')
    // Earlier job formats have no digest. Verify the whole file again after
    // reopening it, and check the download manager's digest when supported.
    if ('digest' in job || 'integrity' in job) {
      assert.equal(job.integrity, 'ok')
      assert.equal(job.digest, digest)
    }
    const { format, common } = await parseFile(file, { duration: true })
    const movie = t.video ? await inspectVideo(file) : undefined
    const duration = t.video ? movie.duration : format.duration
    const reread = createHash('sha256')
    for await (const chunk of createReadStream(file)) reread.update(chunk)
    assert.equal(reread.digest('hex'), digest)
    console.log(t.resourceId, 'file', bytes.length, format.container, duration, 'SHA-256 matched')
    assert.ok(Math.abs(duration - t.duration) < 2)
    if (t.video) {
      console.log('movie dimensions', movie.width, movie.height)
      assert.ok(movie.width > 0 && movie.height > 0 && /mp4|isom/i.test(format.container))
      if (format.duration != null) assert.ok(Math.abs(format.duration - movie.duration) < 2)
    } else assert.ok(format.container === 'MPEG' && common.title === t.title)
    await audit(t)
  }
  for (const t of tracks) {
    assert.ok(t.source === 'QI' && t.duration > 0 && !t.restricted)
    for (const [name, operation] of [
      ['play', listen],
      ['download', download]
    ]) {
      step = name
      await reset()
      try {
        await operation(t)
        console.log('PASS', t.resourceId, name)
      } catch (e) {
        failures++
        console.log('FAIL', t.resourceId, name, e.name, e.code || '')
      }
    }
  }
  if (failures) process.exitCode = 1
} catch (e) {
  console.log('FAIL', sample, step, e.name, e.code || '')
  process.exitCode = 1
} finally {
  await app?.close()
  if (dirname(realpathSync(profile)) === root && basename(profile).startsWith('qi-full-'))
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}

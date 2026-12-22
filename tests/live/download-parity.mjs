// Opt-in live file audit. Run after npm run build. No accounts, logged URLs or retained media.
// node tests/live/download-parity.mjs direct,auto,manual 'QS=晚风=鹿晗=KW'
// Use cold-off,cold alone for a control and a matched download without ever starting playback.
// Optional auto-off/manual-off disable download matching. -alternate exercises the separate
// Match download command if the original request failed.
import { parseFile } from 'music-metadata'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { mkdirSync, statSync, unlinkSync, readFileSync, rmSync, mkdtempSync, writeFileSync } from 'node:fs'
import { dirname, basename, join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { createHash } from 'node:crypto'
import { publicSamples } from '../helpers/media-samples.mjs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const sources = [
  'QQ=Baptism Paul Cardall=Paul Cardall=KW',
  'KG=城南花已开=嗼念倾',
  'NC=城南花已开=三亩地',
  'KW=Baptism=Paul Cardall',
  'MG=new',
  'QS=晚风=鹿晗',
  'QI=晚风=默言',
  'FS=轻音乐',
  'HF',
  'GG',
  'BI',
  'LZ',
  'FA',
  'XM=id:886263989',
  'ME=音乐===2'
]
const [modes = 'direct,auto,manual', ...selected] = process.argv.slice(2)
const folder = resolve('.scratch/runs/reports')
mkdirSync(folder, { recursive: true })
const output = join(folder, 'download-parity-' + Date.now() + '.json')
console.log(basename(output))
const rows = []
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), 'lm-quality-files-')),
  LIGHTMUSIC_TEST_WINDOWS: 'hidden'
}
delete env.ELECTRON_RUN_AS_NODE
const saved = publicSamples.XM.map((id, i) => ({
  id: 'XM-' + createHash('sha256').update(id).digest('hex'),
  source: 'XM',
  format: 'XM',
  title: 'Public sample ' + (i + 1),
  artist: '',
  album: '',
  duration: 0,
  remote: { id }
}))
writeFileSync(
  join(env.LIGHTMUSIC_PROFILE, 'library.json'),
  JSON.stringify({
    version: 1,
    data: Object.fromEntries(saved.map((t) => [t.id, t])),
    lists: [
      { id: 'local', kind: 'local', ids: [], title: '本地音乐' },
      { id: 'liked', kind: 'collection', ids: saved.map((t) => t.id), title: '我喜欢' }
    ],
    prefs: { autoResume: false, hotSearch: false, onlineLyrics: false }
  })
)
const home = env.LIGHTMUSIC_PROFILE,
  media = join(home, 'media')
mkdirSync(media)
let app
try {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const cdp = await w.context().newCDPSession(w)
  const codecs = []
  cdp.on('Media.playerPropertiesChanged', ({ properties }) => {
    for (const p of properties)
      if (p.name === 'kAudioTracks') {
        try {
          const x = JSON.parse(p.value)[0]
          const codec = x?.codec
          if (codec) codecs.push({ codec, rate: x.samples_per_second, channels: x.channels })
        } catch {}
      }
  })
  await cdp.send('Media.enable')
  assert.ok(await w.evaluate(async () => (await window.light.initial()).prefs.autoUpgrade))
  await send({
    type: 'settings',
    patch: {
      playQuality: 999000,
      downloadQuality: 999000,
      javaResolvers: true,
      downloadLyrics: false,
      duplicate: 'rename',
      preferLossless: false,
      skipFailed: false,
      preload: false,
      hotSearch: false,
      diskCache: false,
      onlineLyrics: false,
      connectionRetries: 0,
      fadeStop: false
    }
  })
  const state = () =>
    w.evaluate(async () => {
      const s = await window.light.initial()
      const { clock, peak } = document.querySelector('#audio-system').dataset
      return {
        session: s.session,
        playing: s.playing,
        error: s.error,
        quality: s.actualQuality,
        source: s.actualSource,
        via: s.embeddedSource,
        handoff: !!s.handoff,
        clock: +clock,
        peak: +peak,
        duration: s.duration
      }
    })

  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
    // Observe only the protocol response sent to the player. Ignore speculative resolver probes.
    globalThis.prefixes = []
    globalThis.Response = new Proxy(globalThis.Response, {
      construct(target, args) {
        const r = Reflect.construct(target, args)
        const h = r.headers
        if (
          r.ok &&
          r.body &&
          h.has('access-control-allow-origin') &&
          /^audio\//.test(h.get('content-type')) &&
          (!h.has('content-range') || /bytes 0-/.test(h.get('content-range')))
        ) {
          const reader = r.clone().body.getReader()
          globalThis.prefixes.push(
            (async () => {
              try {
                const chunks = []
                let n = 0
                while (n < 512 * 1024) {
                  const { done, value } = await reader.read()
                  if (done) break
                  chunks.push(value)
                  n += value.byteLength
                  if (n >= 42 && /flac/.test(h.get('content-type'))) break
                }
                return Buffer.concat(chunks)
                  .subarray(0, 512 * 1024)
                  .toString('base64')
              } catch {
                return ''
              } finally {
                void reader.cancel().catch(() => {})
              }
            })()
          )
        }
        return r
      }
    })
  }, media)
  await send({ type: 'chooseFolder' })
  const config = await w.evaluate(async () => {
    const s = await window.light.initial()
    return [s.prefs.playQuality, s.prefs.downloadQuality, s.downloadDestination]
  })
  assert.deepEqual(config, [999000, 999000, 'media'])
  async function sample(source, term) {
    if (source === 'XM' && term === 'sample') return saved
    const tracks = await w.evaluate(
      async ({ source, term }) => {
        if (source === 'MG' && term === 'new')
          return (await window.light.discover('new', '', 1, 'MG')).songs
        if (source === 'ME' || (source === 'XM' && term.startsWith('id:')))
          return (await window.light.discover('programSearch', term, 1, source)).songs
        if (source === 'BI' || (source === 'XM' && term === 'radio')) {
          const kind = source === 'BI' ? 'hot' : 'hotRadio'
          const category = (await window.light.discover(kind, '', 1, source)).items[0]
          if (!category) return []
          const content = source === 'BI' ? 'playlistId' : 'radioId'
          return (await window.light.discover(content, category.id, 1, source)).songs
        }
        if (source === 'LZ') {
          const album = (await window.light.discover('newAlbum', '', 1, 'LZ')).items[0]
          return (await window.light.discover('albumId', album.id, 1, 'LZ')).songs
        }
        return window.light.search(term, source, 1)
      },
      { source, term }
    )
    const rank = (t) =>
      Number(t.title === term) * 16 +
      Number(/beyond/i.test(t.artist)) * 8 +
      Number(!!t.album) * 4 +
      Number(!!t.duration) * 2 +
      Number(!t.restricted)
    const items = tracks.filter((t) => !t.video && t.source === source)
    return source === 'ME' || term === 'new' ? items : items.sort((a, b) => rank(b) - rank(a))
  }

  async function listen(auto, target) {
    const start = Date.now()
    let prev, s, heard
    do {
      await w.waitForTimeout(180)
      s = await state()
      if (s.error && !s.playing) break
      if (s.playing && s.clock > 0.4 && s.clock > prev && s.peak > 0 && (!target || s.source === target)) {
        heard = s
        if (!auto || s.source || /FLAC|Hi-Res|Master|Atmosphere/i.test(s.quality || '') || s.clock > 16)
          break
      }
      prev = s.clock
    } while (Date.now() - start < 34000)
    return heard
  }

  async function run(t, mode, row, target) {
    const cold = mode.startsWith('cold')
    const auto = mode.startsWith('auto')
    const manual = mode.startsWith('manual')
    const downloadSwitch = mode !== 'direct' && !mode.endsWith('-off')
    await send({
      type: 'settings',
      patch: { autoUpgrade: auto, autoSwitch: auto, downloadSwitch }
    })
    const actual = await w.evaluate(async () => {
      const p = (await window.light.initial()).prefs
      return [p.autoUpgrade, p.autoSwitch, p.downloadSwitch]
    })
    assert.deepEqual(actual, [auto, auto, downloadSwitch])
    codecs.length = 0
    await app.evaluate(() => {
      globalThis.prefixes = []
    })
    const before = await state()
    if (!cold) await send({ type: 'play', ids: [t.id] })
    let s = cold
      ? undefined
      : await listen(auto && !!t.album && !!t.artist && !['XM', 'ME'].includes(t.source))
    if (manual) {
      const { session } = await state()
      const token = crypto.randomUUID()
      try {
        const options = await w.evaluate(({ session, token }) => window.light.findSources(session, token), {
          session,
          token
        })
        const list = options.filter((o) => o.source !== t.source && (!target || o.source === target))
        row.choices = [...new Set(list.map((o) => o.source))]
        for (const alt of list) {
          const msg = await send({ type: 'switchSource', session, id: alt.id, token })
          if (msg) continue
          s = await listen(false, alt.source)
          if (s) {
            row.selected = {
              title: alt.title,
              artist: alt.artist,
              album: alt.album,
              duration: alt.duration
            }
            break
          }
        }
        if (!s?.source || s.source === t.source) return (row.error = 'no manual switch')
      } finally {
        await w.evaluate((token) => window.light.cancelSources(token), token)
      }
    }
    if (!s && !cold) {
      row.error = (await state()).error || 'no decoded audio'
      if (auto) return
    }
    // The handoff ID stays set on a promoted deck. Read state again after Chromium publishes its decoder.
    if (s) {
      await w.waitForTimeout(1350)
      const settled = await state()
      assert.ok(
        settled.playing && settled.clock > s.clock && !settled.error,
        'playback stopped before download'
      )
      if (manual) assert.equal(settled.source, s.source)
      s = { ...settled, peak: Math.max(s.peak, settled.peak) }
    }
    const prefix = s ? await app.evaluate(async () => (await globalThis.prefixes.at(-1)) || '') : ''
    const head = Buffer.from(prefix, 'base64')
    const sig = fingerprint(head)
    const flac = head.toString('ascii', 0, 4) === 'fLaC' && head.length >= 42
    if (s)
      row.play = {
        source: s.source || t.source,
        handoff: s.handoff,
        via: s.via,
        quality: s.quality,
        duration: s.duration,
        clock: +s.clock.toFixed(2),
        peak: +s.peak.toFixed(4),
        ...codecs.at(-1),
        ...(flac
          ? { bits: 1 + ((head.readUInt16BE(20) >> 4) & 31), rate: head.readUIntBE(18, 3) >>> 4 }
          : {})
      }
    const transfer = async (type) => {
      // A second download of a completed track gets a new job ID. The
      // original record survives even after its audited file is removed.
      const completed = await w.evaluate(
        async (id) =>
          (await window.light.initial()).jobs
            .filter((j) => (j.trackId || j.id) === id && j.state === '已完成')
            .map((j) => j.id),
        t.id
      )
      await send({ type, id: t.id })
      let job
      for (let i = 0; i < 300; i++) {
        await w.waitForTimeout(200)
        job = await w.evaluate(
          async ({ id, completed }) =>
            (await window.light.initial()).jobs.find(
              (j) => (j.trackId || j.id) === id && j.kind === 'music' && !completed.includes(j.id)
            ),
          { id: t.id, completed }
        )
        if (job && !['等待中', '下载中'].includes(job.state)) break
      }
      return job
    }
    let job = await transfer('download')
    if (job?.state === '失败' && mode.endsWith('-alternate')) {
      row.originalFailure = job.reason
      job = await transfer('downloadAlternative')
      assert.ok(job?.matchOnly)
    }
    if (cold) {
      const after = await state()
      assert.equal(before.playing, false)
      assert.equal(after.playing, false)
      assert.equal(after.session, before.session)
      assert.equal(codecs.length, 0)
      row.startedPlayback = false
    }
    if (!job) return (row.download = { error: 'not offered' })
    row.download = {
      state: job.state,
      source: job.actualSource,
      quality: job.actualQuality,
      reason: job.reason,
      higherPlaybackQuality: job.higherPlaybackQuality
    }
    if (job.state !== '已完成') {
      if (['下载中', '等待中'].includes(job.state)) await send({ type: 'cancel', id: job.id })
      return
    }
    assert.ok(job.fileName && basename(job.fileName) === job.fileName)
    const file = join(media, job.fileName)
    assert.equal(statSync(file).size, job.bytes)
    assert.equal(job.bytes, job.total)
    const { format: m } = await parseFile(file, { duration: true, skipCovers: true })
    const seconds = process.platform === 'win32' ? fullDecode(file, home) : undefined
    const disk = fingerprint(readFileSync(file))
    row.file = {
      bytes: job.bytes,
      codec: m.codec,
      lossless: m.lossless,
      rate: m.sampleRate,
      bits: m.bitsPerSample,
      channels: m.numberOfChannels,
      kbps: Math.round(m.bitrate / 1000),
      seconds: +m.duration?.toFixed(2),
      decoded: seconds
    }
    if (sig && disk && flac === m.lossless)
      row.file[flac ? 'sameStreamInfo' : 'samePrefix'] = sig.equals(disk)
    if (seconds !== undefined && (!seconds || (m.duration && Math.abs(m.duration - seconds) > 2)))
      throw Error('incomplete decode')
    const tier = (rate) => (rate >= 300 ? 3 : rate >= 180 ? 2 : rate > 0 ? 1 : 0)
    const played =
      flac || /FLAC|Hi-Res/i.test(s?.quality || '') ? 4 : tier(Number(s?.quality?.match(/(\d+) kbps/)?.[1]))
    const saved = m.lossless ? 4 : tier(row.file.kbps)
    if (s && saved && played > saved) {
      row.mismatch = true
      if (downloadSwitch || !job.higherPlaybackQuality) process.exitCode = 1
    }
    unlinkSync(file)
  }
  for (const key of selected.length ? selected : sources) {
    const [source, term = '海阔天空', artist, target, index] = key.split('=')
    let entries
    for (const mode of modes.split(',')) {
      assert.match(mode, /^(?:direct|cold(?:-off)?|(?:manual|auto)(?:-(?:off|alternate))?)$/)
      const row = { source, mode, term }
      try {
        const all = entries?.length ? entries : (entries = await sample(source, term))
        const t = (artist ? all.filter((t) => t.artist.toLowerCase().includes(artist.toLowerCase())) : all)[
          Number(index || 0)
        ]
        if (!t) row.error = 'empty'
        else {
          Object.assign(row, { title: t.title, artist: t.artist, album: t.album })
          await run(t, mode, row, target)
        }
      } catch (e) {
        row.error =
          e.message.match(
            /search-[a-z]+|incomplete decode|discover|timeout|not available|restricted|aborted/i
          )?.[0] || e.name
        if (['AssertionError', 'TypeError', 'ReferenceError'].includes(e.name)) throw e
        if (row.error === 'incomplete decode') process.exitCode = 1
      }
      if ((await state()).playing) await send({ type: 'toggle' })
      for (const field of [row, row.download || {}])
        for (const k of ['error', 'reason', 'originalFailure'])
          if (field[k] && /https?:|[\\/]/i.test(field[k])) field[k] = 'service unavailable'
      rows.push(row)
      writeFileSync(output, JSON.stringify(rows, null, 2) + '\n')
      console.log(JSON.stringify(row))
    }
  }
} finally {
  await app?.close()
  if (dirname(home) === resolve(tmpdir()) && /^lm-quality-files-[\w-]+$/.test(basename(home)))
    rmSync(home, { recursive: true, force: true, maxRetries: 4 })
}
function fullDecode(file, dir) {
  const gst = resolve('resources/gstreamer'),
    bin = join(gst, 'bin')
  const result = spawnSync(
    join(bin, 'gst-launch-1.0.exe'),
    [
      '-q',
      'uridecodebin',
      'uri=' + pathToFileURL(file).href,
      '!',
      'audioconvert',
      '!',
      'audioresample',
      '!',
      'audio/x-raw,format=S16LE,channels=1,rate=16000',
      '!',
      'filesink',
      'location=decoded.pcm'
    ],
    {
      cwd: dir,
      windowsHide: true,
      timeout: 45000,
      env: {
        ...process.env,
        PATH: bin + ';' + process.env.PATH,
        GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
        GST_PLUGIN_PATH: '',
        GST_REGISTRY_FORK: 'no',
        GST_REGISTRY: join(dir, 'reg.bin'),
        GST_PLUGIN_SCANNER: join(gst, 'libexec/gstreamer-1.0/gst-plugin-scanner.exe')
      }
    }
  )

  if (result.status !== 0) return 0
  const pcm = join(dir, 'decoded.pcm')
  const seconds = statSync(pcm).size / 32000
  unlinkSync(pcm)
  return +seconds.toFixed(2)
}
// Ignore rewritten tags. Compare FLAC STREAMINFO (including audio MD5), or the start of MP3/AAC frames.
function fingerprint(b) {
  if (b.length < 42) return
  if (b.toString('ascii', 0, 4) === 'fLaC' && !(b[4] & 127)) {
    if (b.subarray(26, 42).some((x) => x)) return b.subarray(18, 42)
    return
  }
  const mp4 = b.toString('ascii', 4, 8) === 'ftyp'
  let pos = mp4 ? b.indexOf('mdat') + 4 : 0
  if (mp4 && pos === 3) return
  if (b.toString('ascii', 0, 3) === 'ID3') pos = 10 + b.subarray(6, 10).reduce((a, x) => a * 128 + x, 0)
  if (!mp4 && !(b[pos] === 255 && (b[pos + 1] & 224) === 224)) return
  if (b.length >= pos + 16384) return b.subarray(pos, pos + 16384)
}

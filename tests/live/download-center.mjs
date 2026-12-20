// Opt-in public download checks on a real Electron player. Reports contain no URLs, local paths or media.
import { _electron as electron } from 'playwright'
import { createHash } from 'node:crypto'
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  createReadStream,
  statSync,
  rmSync,
  existsSync
} from 'node:fs'
import { join, resolve, extname, basename } from 'node:path'
import { tmpdir } from 'node:os'
import { parseFile } from 'music-metadata'
import { auditResume } from '../helpers/resume-audit.mjs'
import { publicSamples } from '../helpers/media-samples.mjs'
import recordings from '../helpers/download-recordings.json' with { type: 'json' }
const fallback = process.env.LIGHTMUSIC_TEST_FALLBACK === '1'
const forumCheck = process.env.LIGHTMUSIC_TEST_FORUM === '1'
const continuation = process.env.LIGHTMUSIC_TEST_CONTINUATION === '1'
const fixed = continuation || forumCheck || fallback || process.env.LIGHTMUSIC_TEST_RECORDINGS === '1'

const specs = {
  NC: ['城南花已开', '三亩地'],
  KG: ['城南花已开', '三亩地'],
  QQ: ['Baptism Paul Cardall', 'Paul Cardall'],
  KW: ['Baptism', 'Paul Cardall'],
  QS: ['晚风', '鹿晗'],
  MG: ['new'],
  QI: ['晚风', '默言'],
  XM: ['id:886263989'],
  ME: ['id:5883161'],
  FS: ['轻音乐'],
  HF: ['海阔天空'],
  GG: ['海阔天空'],
  BI: ['recommended'],
  LZ: ['newAlbum'],
  FA: ['hotSongs'],
  HK: ['mvTop'],
  YY: ['saved'],
  DB: ['hotRadio'],
  DT: ['newAlbum']
}
if (fallback) {
  // A second shared release has a matching NetEase entry as well.
  for (const [src, id] of [
    ['QQ', '0016hfoy28wyTn'],
    ['KW', '28512320']
  ]) {
    specs[src] = specs.NC
    recordings[src] = { ...recordings.NC, duration: 271, remote: { id } }
  }
}
const selected = continuation
  ? ['FS', 'QS']
  : forumCheck
    ? ['HF', 'GG']
    : fallback
      ? ['QQ', 'KW']
      : process.argv.slice(2)
const videos = [
  'NC=mvTop',
  'KG=mvTop',
  'QQ=mv',
  'KW=mv',
  'QI=mvTop',
  'FS=mvTop',
  'BI=mvTop',
  'FA=mvTop',
  'LZ=mvTop'
]
const routes = selected.length ? selected : [...Object.keys(specs), ...videos]
const home = mkdtempSync(join(tmpdir(), 'lm-download-audit-'))
const media = join(home, 'files')
mkdirSync(media)
const out = resolve('.scratch/runs/reports')
mkdirSync(out, { recursive: true })
const report = join(out, 'download-center-' + process.platform + '-' + Date.now() + '.json')
console.log('REPORT', basename(report))
const data = {}
for (const src of ['XM', 'YY']) {
  const video = src === 'YY'
  for (const [i, key] of publicSamples[src].entries()) {
    const id = src + '-' + (video ? 'MV-' : '') + createHash('sha256').update(key).digest('hex')
    data[id] = {
      id,
      video,
      source: src,
      format: video ? 'MV' : src,
      title: 'Public sample ' + (i + 1),
      artist: '',
      album: '',
      remote: { id: key },
      duration: 0
    }
  }
}
// Save only public catalogue metadata in this disposable profile. Prefer
// the live result when present. A different chart rank must never change IDs.
const pinned = new Map()
if (fixed) {
  for (const [key, entry] of Object.entries(recordings)) {
    const source = key.slice(-2)
    const video = key.startsWith('v') || ['HK', 'YY'].includes(key)
    const id = source + (video ? '-MV-' : '-') + createHash('sha256').update(entry.remote.id).digest('hex')
    pinned.set(key, id)
    data[id] = { ...entry, source, video, id, format: video ? 'MV' : source }
  }
}
writeFileSync(
  join(home, 'library.json'),
  JSON.stringify({
    version: 1,
    folder: media,
    data,
    lists: [
      { id: 'local', kind: 'local', title: 'Local', ids: [] },
      { id: 'liked', kind: 'collection', title: 'Saved', ids: Object.keys(data) }
    ],
    prefs: { autoResume: false, onlineLyrics: false, hotSearch: false, suggest: false }
  })
)
const rows = []
function write() {
  writeFileSync(
    report,
    JSON.stringify(
      { platform: process.platform, arch: process.arch, time: new Date().toISOString(), fixed, rows },
      null,
      2
    ) + '\n'
  )
}
const fileDigest = async (p) => {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(p)) hash.update(chunk)
  return hash.digest('hex')
}
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: home,
  LIGHTMUSIC_TEST_WINDOWS: 'hidden',
  LIGHTMUSIC_TAG_TEST: '1'
}
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({
    args: [resolve(process.env.LIGHTMUSIC_TEST_APP || '.'), '--mute-audio'],
    env
  })
  const events = []
  app.process().stderr.on('data', (chunk) => {
    for (const m of String(chunk).matchAll(/LM_CHECK ([a-zA-Z0-9_.-]{1,72})/g)) {
      events.push(m[1])
      console.log('CHECK', m[1])
    }
  })
  // Only retain HTTP status, validator capabilities and known transport errors.
  // Never serialize a URL, request headers, a cookie or a response body.
  await app.evaluate(() => {
    const request = globalThis.fetch
    globalThis.downloadAudit = []
    globalThis.fetch = async (...args) => {
      const log = globalThis.downloadAudit
      try {
        const r = await request(...args)
        if (r.status >= 400) log.push(String(r.status))
        const host = new URL(r.url || 'https://invalid.example').hostname
        if (host === 'music.91q.com' || host === 'music.taihe.com') {
          const path = new URL(r.url).pathname
          if (path === '/v1/song/tracklink' || path === '/v1/video/info')
            log.push((path.endsWith('tracklink') ? 'qi.link.' : 'qi.video.') + r.status)
        }
        if (host.endsWith('.dmhmusic.com')) {
          const kind =
            host === 'api-m3u8.dmhmusic.com' ? 'list' : host.startsWith('video') ? 'segment' : 'file'
          const tag = 'qi.' + kind + '.' + r.status
          if (!log.includes(tag)) log.push(tag)
        }
        if (host === 'video-api.yinyuetai.com') log.push('yy.detail.' + r.status)
        if (host === '5sing.kugou.com') log.push('fs.page.' + r.status)
        if (host === 'mobileapi.5sing.kugou.com') log.push('fs.mobile.' + r.status)
        if (host === 'service.5sing.kugou.com') {
          log.push('fs.service.' + r.status)
          if (
            new URL(r.url).pathname === '/song/getsongurl' &&
            Number(r.headers.get('content-length')) < 65536
          ) {
            const reply = await r
              .clone()
              .json()
              .catch(() => null)
            const data = reply?.data
            if (data) {
              const levels = ['lq', 'hq', 'sq'].filter((v) => data[v + 'url'] || data[v + 'url_backup'])
              log.push('fs.levels.' + (levels.join('.') || 'none'))
              if (data.canDownload === true || Number(data.canDownload) === 1) log.push('fs.granted')
            }
          }
        }
        if (host.endsWith('.douyinvod.com')) {
          const type = (r.headers.get('content-type') || '').split(';')[0].toLowerCase()
          const kind = /^(?:video|audio|application|text)\/[a-z0-9.-]{1,24}$/.test(type)
            ? type.replace('/', '_')
            : 'unknown'
          log.push('qs.' + r.status + '.' + kind)
        }
        if (args[1]?.headers?.Range && r.status === 200) log.push('range.ignored')
        if (/^(audio|video)\//i.test(r.headers.get('content-type') || '')) {
          const h = r.headers
          const tag = h.get('etag')
          const mime = h.get('content-type')?.split(';')[0].trim().toLowerCase()
          if (mime && /^(?:audio|video)\/[a-z0-9.-]{1,20}$/.test(mime)) log.push(mime.replace('/', '_'))
          log.push(
            'M' +
              r.status +
              (tag ? (tag.startsWith('"') ? 'E' : 'W') : '-') +
              (h.has('last-modified') ? 'D' : '-') +
              (h.has('content-digest') ? 'H' : '-') +
              (h.has('accept-ranges') ? 'R' : '-') +
              (h.has('content-md5') ? 'C' : '-')
          )
        }
        return r
      } catch (error) {
        if (error.name === 'TimeoutError') log.push('timeout')
        const code = error.cause?.code || error.code
        if (/^(E[A-Z_]+|UND_ERR_[A-Z_]+)$/.test(code)) log.push(code)
        throw error
      }
    }
  })
  const diagnostics = async () => {
    const http = await app.evaluate(() => globalThis.downloadAudit.splice(0))
    const counts = ['fs.service.200', 'fs.page.200', 'fs.mobile.200']
      .map((key) => [key, http.filter((value) => value === key).length])
      .filter(([, total]) => total)
      .map(([key, total]) => key + '.x' + total)
    const steps = events.splice(0)
    const transfers = steps.filter((v) => /^(save|restore)\./.test(v))
    return [
      ...transfers,
      ...new Set([...steps.filter((v) => !/^(save|restore)\./.test(v)), ...counts, ...http])
    ].slice(0, 18)
  }
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const state = () => w.evaluate(async () => (await window.light.initial()).jobs)
  const settings = (patch) => send({ type: 'settings', patch })
  const manage = (operation, id) => send({ type: 'downloadCenter', operation, jobIds: [id] })
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
  }, media)
  await send({ type: 'chooseFolder' })
  await send({ type: 'defaultVideoFolder' })
  await settings({
    language: 'en',
    downloadSwitch: fallback || forumCheck,
    downloadLyrics: true,
    downloadLyricTracks: true,
    lyricLrcCopy: true,
    verbatimTimeline: true,
    duplicate: 'rename',
    downloadQuality: 128000,
    mvDownloadQuality: 480,
    javaResolvers: true,
    hotSearch: false,
    diskCache: false,
    connectionRetries: 2,
    mediaTimeout: 15,
    concurrency: 1,
    downloadPreview: false
  })
  const cfg = await w.evaluate(async () => {
    const s = await window.light.initial()
    return [s.downloadDestination, s.prefs.downloadLyrics, s.prefs.downloadQuality]
  })
  if (cfg[0] !== basename(media) || !cfg[1] || cfg[2] !== 128000) throw Error('Invalid isolated profile')
  async function catalogue(src, term) {
    if (term === 'saved') return Object.values(data).filter((t) => t.source === src)
    return w.evaluate(
      async ({ src, term }) => {
        const open = (kind, key = '') => window.light.discover(kind, key, 1, src)
        if (['recommended', 'newAlbum', 'hot'].includes(term)) {
          const entries = (await open(term)).items || []
          if (src === 'DT') return entries
          if (!entries.length) return []
          return (await open(term === 'newAlbum' ? 'albumId' : 'playlistId', entries[0].id)).songs || []
        }
        if (term.startsWith('id:')) return (await open('programSearch', term)).songs || []
        if (term === 'hotRadio') return (await open(term)).items || []
        if (['mvTop', 'new', 'hotSongs', 'programSearch', 'mv'].includes(term))
          return (
            (await open(term, term === 'programSearch' ? '音乐' : term === 'mv' ? '夜曲' : '')).songs || []
          )
        return window.light.search(term, src, 1)
      },
      { src, term }
    )
  }
  async function inspect(t, j) {
    const result = {
      state: j.state,
      source: j.actualSource,
      quality: j.actualQuality,
      issue: j.issue,
      attempts: j.attempts,
      reason: j.reason?.replace(/(?:https?:|[a-z]:[\\/]|\/)[^\s]+/gi, '…').slice(0, 110)
    }
    if (j.state !== '已完成') return result
    if (!j.fileName || basename(j.fileName) !== j.fileName) throw Error('file')
    const p = join(media, j.fileName),
      stem = p.slice(0, -extname(p).length)
    result.bytes = statSync(p).size
    result.integrity = result.bytes > 0 && j.total === result.bytes && (await fileDigest(p)) === j.digest
    if (!result.integrity) process.exitCode = 1
    result.ext = j.format
    if (j.kind === 'lyrics') {
      result.lyrics = result.integrity ? [j.format] : []
      return result
    }
    const info = await parseFile(p, { duration: true }).catch(() => null)
    result.duration = info?.format.duration && +info.format.duration.toFixed(2)
    result.expected = t.duration || undefined
    if (!t.video) {
      result.tags = info
        ? {
            title: info.common.title === t.title,
            artist: t.artist ? info.common.artist === t.artist : undefined,
            album: t.album ? info.common.album === t.album : undefined,
            art: !!info.common.picture?.length,
            warning: !!j.tagWarning
          }
        : null
      if (
        !result.tags?.title ||
        result.tags.artist === false ||
        result.tags.album === false ||
        result.tags.warning
      )
        process.exitCode = 1
      result.kbps = info?.format.bitrate && Math.round(info.format.bitrate / 1000)
      result.lyrics = await Promise.all(
        (j.lyricFiles || []).map(async (r) => {
          const f = stem + '.' + r.suffix
          const ok =
            existsSync(f) &&
            statSync(f).size === r.bytes &&
            r.bytes > 0 &&
            (await fileDigest(f)) === r.sha256
          if (!ok) process.exitCode = 1
          return ok ? r.suffix : 'invalid'
        })
      )
    }
    return result
  }
  async function transfer(t, mode, base) {
    await diagnostics()
    const before = await state()
    const prior = before.find((j) => j.id === t.id)
    const pause =
      mode === 'direct' ||
      mode === 'switch' ||
      (mode === 'upgrade' && process.env.LIGHTMUSIC_TEST_UPGRADE_RESUME === '1')
    await settings({ downloadLimit: pause ? 384 : 0 })
    if (mode === 'upgrade') await manage('upgrade', base.id)
    else
      await send({
        type: mode === 'switch' ? 'downloadAlternative' : mode === 'lyrics' ? 'downloadLyric' : 'download',
        id: t.id
      })
    const current = (await state()).find(
      (j) =>
        (j.trackId || j.id) === t.id &&
        (mode === 'direct' ||
          !before.some((v) => v.id === j.id) ||
          (mode === 'switch' && j.matchOnly && !prior?.matchOnly))
    )
    if (!current) return { result: { state: 'not-eligible' } }
    const get = async () => (await state()).find((j) => j.id === current.id)
    let j = current,
      paused,
      stop
    const start = Date.now()
    while (j && (j.busy || ['下载中', '已暂停', '等待中'].includes(j.state))) {
      if (
        !stop &&
        (Date.now() - start > (mode === 'direct' ? 55000 : 65000) ||
          j.total > 256 * 1024 * 1024 ||
          j.bytes > 256 * 1024 * 1024)
      ) {
        stop = j.total > 256 * 1024 * 1024 || j.bytes > 256 * 1024 * 1024 ? 'size-limit' : 'timeout'
        await send({ type: 'cancel', id: j.id })
      }
      if (stop && Date.now() - start > 80000) throw Error('timed out')
      if (
        !stop &&
        pause &&
        !paused &&
        j.phase === 'transfer' &&
        j.bytes > (t.source === 'BI' && t.video && j.total > 4 * 1048576 ? 1048576 : 0) &&
        (!j.total || j.bytes < j.total)
      ) {
        await manage('pause', j.id)
      }
      if (!stop && j.state === '已暂停' && !j.busy) {
        const live = j.phase === 'transfer' && !j.checkpointBytes
        paused = {
          received: j.bytes,
          checkpoint: live ? j.bytes : j.checkpointBytes || 0,
          reason: j.restartReason,
          live
        }
        await settings({ downloadLimit: 0 })
        await manage('resume', j.id)
      }
      await w.waitForTimeout(120)
      j = await get()
    }
    if (!j) throw Error('missing job')
    const result = await inspect(t, j)
    result.trace = await diagnostics()
    if (stop) result.limit = stop
    if (paused) {
      const last = j.resumedBytes || 0
      if (
        result.integrity &&
        paused.live &&
        last &&
        (!result.trace.includes('park.' + last) || !result.trace.includes('continue.' + last))
      )
        throw Error('unverified live transfer')
      const restored = result.integrity ? auditResume(paused.checkpoint, last, result.trace) : last
      result.pause = { ...paused, restored, last, reason: j.restartReason || paused.reason }
      if (!result.integrity && paused.checkpoint) result.trace.unshift('saved.' + paused.checkpoint)
    }
    if (mode === 'switch' && j.state === '已完成' && j.actualSource === t.source) {
      result.wrongSource = true
      process.exitCode = 1
    }
    return { j, result }
  }
  for (const route of routes) {
    const [src, custom, artist, sample] = route.split('=')
    if (!specs[src]) throw Error('Unknown source')
    const [term, preferred] = custom ? [custom, artist] : specs[src]
    const row = { src, term, videoProbe: videos.includes(route) || undefined }
    rows.push(row)
    if (src === 'DB' || src === 'DT') {
      row.scope = 'catalogue'
      row.count = 0
    }
    try {
      await diagnostics()
      const pin = fixed && pinned.get((row.videoProbe ? 'v' : '') + src)
      const items = await catalogue(src, term).catch((error) => {
        if (!pin) throw error
        row.lookupFailed = true
        return []
      })
      if (pin) {
        row.pin = pin.slice(-12)
        const live = items.find((t) => t.id === pin)
        row.selection = live ? 'live' : 'saved'
        if (!live) items.push(data[pin])
      }
      row.catalogue = await diagnostics()
      if (sample && src === 'QS') {
        for (let page = 2; page <= 7 && !items.some((t) => t.id?.endsWith(sample)); page++) {
          const more = await w.evaluate(({ term, page }) => window.light.search(term, 'QS', page), {
            term,
            page
          })
          items.push(...more)
          if (more.length < 30) break
        }
        if (!items.some((t) => t.id?.endsWith(sample))) throw Error('sample unavailable')
      }
      row.count = items.length - Number(row.selection === 'saved')
      if (row.scope === 'catalogue') continue
      const video = src === 'HK' || src === 'YY' || term === 'mvTop' || term === 'mv'
      const rank = (t) =>
        Number(src === 'QI' && term === '晚风' && t.id.endsWith('0325e689c0ab')) * 200 +
        Number(!!preferred && t.artist?.toLowerCase().includes(preferred.toLowerCase())) * 100 +
        Number(t.title === term) * 10 +
        Number(!!t.album) * 3 +
        Number(t.duration > 10 && t.duration < 360) * 2 +
        Number(!t.noDownload)
      const tracks = items
        .filter(
          (t) =>
            t.source === src &&
            !!t.video === video &&
            t.id &&
            (!pin || t.id === pin) &&
            (!sample || t.id.endsWith(sample))
        )
        .sort((a, b) => rank(b) - rank(a))
      row.scope = video ? 'video' : 'audio'
      row.tried = []
      if (pin && tracks.length !== 1) throw Error('sample unavailable')
      for (const t of tracks.slice(0, src === 'YY' ? 3 : 2)) {
        const trial = { key: t.id.slice(-12) }
        row.tried.push(trial)
        const { j, result } = await transfer(t, 'direct')
        trial.direct = result
        if (!video && ['ME', 'BI', 'QI'].includes(src) && !result.lyrics?.length)
          trial.lyricOnly = (await transfer(t, 'lyrics')).result
        write()
        if (!j || j.state !== '已完成') continue
        if (!video) {
          const file = join(media, j.fileName)
          trial.upgrade = (await transfer(t, 'upgrade', j)).result
          trial.originalRetained = existsSync(file) && (await fileDigest(file)) === j.digest
          if (!trial.originalRetained) process.exitCode = 1
        }
        break
      }
      if (!video && tracks.length && src !== 'ME' && src !== 'XM') {
        const track = tracks[row.tried.findIndex((i) => i.direct?.integrity)] || tracks[0]
        row.switch = (await transfer(track, 'switch')).result
      }
    } catch (e) {
      row.trace = await diagnostics()
      row.error = ['file', 'missing job', 'timed out', 'sample unavailable'].includes(e.message)
        ? e.message
        : 'catalogue or transfer error'
      if (row.pin || row.tried?.length) process.exitCode = 1
    } finally {
      write()
      console.log('SOURCE', JSON.stringify(row))
      if (continuation || forumCheck || (fixed && selected.length === 1 && route === 'QS')) {
        const trial = row.tried?.[0]
        if (!row.pin || trial?.key !== row.pin || (!forumCheck && !trial?.direct?.integrity))
          process.exitCode = 1
        const results = [trial?.direct, trial?.upgrade, row.switch].map((job) => {
          const p = job?.pause
          if (p?.restored && p.restored !== p.checkpoint) process.exitCode = 1
          const trace = job?.trace?.filter((v) => /^[A-Za-z0-9._-]{1,72}$/.test(v)).join(',')
          const origin = job?.integrity && /^[A-Z]{2}$/.test(job.source) ? job.source : 'unavailable'
          return [origin, job?.bytes || 0, p?.checkpoint || 0, p?.restored || 0, trace].join('/')
        })
        const group = continuation ? 'SESSION ' + src : forumCheck ? 'FORUM ' + src : 'AUDIO'
        const report = [group, row.pin, ...results].join(' ')
        console.log((process.env.GITHUB_ACTIONS ? '::notice::' : '') + report)
      }
      if (fixed && selected.length === 1 && route === 'BI=mvTop') {
        const job = row.tried?.[0]?.direct
        const p = job?.pause
        if (
          !row.pin ||
          !job?.integrity ||
          job.source !== 'BI' ||
          (p?.restored && p.restored !== p.checkpoint)
        )
          process.exitCode = 1
        const media = job?.trace?.filter((code) => /^M[0-9A-Z-]+$/.test(code)).join(',')
        console.log(
          (process.env.GITHUB_ACTIONS ? '::notice::' : '') +
            'MIRROR ' +
            [row.pin, job?.bytes, p?.checkpoint || 0, p?.restored || 0, media].join(' ')
        )
      }
      if (fallback) {
        const trial = row.tried?.[0]
        const describe = (job) => {
          if (!job?.integrity || !/^[A-Z]{2}$/.test(job.source)) return 'unavailable'
          const p = job.pause
          if (p?.restored && p.restored !== p.checkpoint) process.exitCode = 1
          return [
            job.source,
            job.bytes,
            p?.restored || 0,
            Math.round(job.duration || 0),
            job.tags?.title && job.tags?.artist ? 'tags' : 'missing'
          ].join('.')
        }
        if (
          !trial?.direct?.integrity ||
          !trial.originalRetained ||
          row.error ||
          !row.pin ||
          trial.key !== row.pin ||
          !row.switch?.integrity ||
          Math.abs((trial.direct.duration || 0) - 271) > 3
        )
          process.exitCode = 1
        const label = [
          src,
          row.pin,
          'automatic',
          describe(trial?.direct),
          'upgrade',
          describe(trial?.upgrade),
          'explicit',
          describe(row.switch)
        ].join(' ')
        console.log((process.env.GITHUB_ACTIONS ? '::notice::' : '') + 'FALLBACK ' + label)
      }
    }
  }
} finally {
  await app?.close()
  rmSync(home, { recursive: true, force: true, maxRetries: 3 })
}

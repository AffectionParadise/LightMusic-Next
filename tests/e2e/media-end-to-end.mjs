// Real network / Electron integration. Explicit alternate downloads are recorded separately.
// A fresh profile isolates the real catalogue and saved public ID tests.
import { createHash } from 'node:crypto'
import { parseFile } from 'music-metadata'
import { recommendationTracks } from '../helpers/recommendation-sample.mjs'
import { profileTracks } from '../helpers/user-sample.mjs'
import { _electron as electron } from 'playwright'
import { basename, dirname, join, resolve } from 'node:path'
import { mkdirSync, mkdtempSync, writeFileSync, statSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { savedSamples } from '../helpers/media-samples.mjs'

const cases = [
  'NC:search',
  'KG:search',
  'QQ:search',
  'KW:search',
  'MG:new',
  'QI:search',
  'FS:search',
  'HF:search',
  'GG:search',
  'FA:hotSongs',
  'LZ:newAlbum',
  'BI:recommended',
  'QS:search',
  'ME:programSearch',
  'XM:programSearch',
  'NC:mvTop',
  'KG:mvTop',
  'QQ:mvTop',
  'KW:mv',
  'QI:mvTop',
  'FS:mvTop',
  'HK:mvTop',
  'BI:mvTop',
  'YY:mv',
  'FA:mvTop',
  'LZ:mvTop'
]
const nativeOnly = process.argv.includes('--native')
const mvQuality = process.argv.includes('--mv-1080') ? 1080 : 720
const executablePath = process.env.PACKAGED_EXE
const compareFiles = process.argv.includes('--java-download')
const downloadFirst = process.argv.includes('--download-first')
if (downloadFirst) assert.ok(compareFiles, 'Use --download-first with --java-download')
const compare = compareFiles || process.argv.includes('--java')
const snapshots = compare ? await import('../helpers/parity-samples.mjs') : undefined
const recovery = process.argv.includes('--download-recovery')
const args = process.argv
  .slice(2)
  .filter(
    (x) =>
      ![
        '--native',
        '--mv-1080',
        '--java',
        '--java-download',
        '--download-first',
        '--download-recovery'
      ].includes(x)
  )
const targets = args.length ? args : compare ? snapshots.playbackMatrix : cases
if (!targets.every((x) => /^[A-Z]{2}:[A-Za-z]+(?:@[1-9]\d{0,3})?$/.test(x)))
  throw Error('Use source:route arguments')
if (compareFiles)
  assert.ok(
    !nativeOnly &&
      args.length > 0 &&
      args.length <= 4 &&
      args.every(
        (x) =>
          !x.includes(':mv') &&
          snapshots.playbackMatrix
            .concat(
              'NC:nocturne',
              'NC:nightSong',
              'MG:direct',
              'HF:direct',
              'GG:direct',
              'QS:direct',
              'QI:search@2',
              'NC:programSearch@1',
              'MG:new@3',
              'HF:hotSongs@1',
              'GG:hotSongs@1',
              'QS:instrumental@15'
            )
            .includes(x)
      )
  )
const samples = compare ? await snapshots.collectSamples(targets) : undefined
const files = compareFiles ? await import('../reference/download-reference.mjs') : undefined
const reference = await files?.compareJavaDownloads(samples, recovery ? 320000 : 128000)
const profile = mkdtempSync(join(tmpdir(), 'LightMusic-verify-'))
const folder = join(profile, 'media')
mkdirSync(folder)
if (compare || targets.some((t) => t.endsWith(':saved'))) {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true }
  })
  try {
    const { remoteTrack } = await server.ssrLoadModule('/src/services/media/remote.ts')
    const rows = compare
      ? Object.values(samples)
          .flat()
          .map((r) => r.t)
      : targets
          .filter((t) => t.endsWith(':saved'))
          .flatMap((t) => savedSamples(t.split(':')[0], remoteTrack))
    const data = Object.fromEntries(rows.map((t) => [t.id, t]))
    writeFileSync(
      join(profile, 'library.json'),
      JSON.stringify({
        version: 1,
        data,
        lists: [
          { id: 'local', kind: 'local', title: 'Local', ids: [] },
          { id: 'liked', kind: 'collection', title: 'Saved', ids: Object.keys(data) }
        ]
      })
    )
  } finally {
    await server.close()
  }
}
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const report = {
  date: new Date().toISOString(),
  ...(compareFiles && { downloadFirst }),
  javaResolvers: !nativeOnly,
  packaged: !!executablePath,
  autoSwitch: false,
  downloadSwitch: false,
  playQuality: 128000,
  downloadQuality: recovery ? 320000 : 128000,
  downloadLyrics: recovery,
  mvQuality,
  mvDownloadQuality: mvQuality,
  results: {}
}
const dest = join(
  '.scratch/runs',
  compare
    ? args.length
      ? 'media-parity-' +
        (process.env.LIGHTMUSIC_PARITY_REPORT?.replace(/[^a-z0-9-]/gi, '') || 'retry') +
        '.json'
      : 'media-parity.json'
    : args.length
      ? 'media-test-' + targets.join('-').replaceAll(':', '_') + '.json'
      : 'media-test.json'
)
mkdirSync('.scratch/runs', { recursive: true })
const app = await electron.launch({
  executablePath,
  args: executablePath
    ? ['--mute-audio']
    : [resolve(process.env.LIGHTMUSIC_TEST_APP || '.'), '--mute-audio'],
  env
})
try {
  report.version = await app.evaluate(({ app }) => app.getVersion())
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const read = () => w.evaluate(() => window.light.initial())
  const send = (command) => w.evaluate((c) => window.light.send(c), command)
  assert.equal((await read()).prefs.javaResolvers, true)
  for (const javaResolvers of [false, true]) {
    await send({ type: 'settings', patch: { javaResolvers } })
    assert.equal((await read()).prefs.javaResolvers, javaResolvers)
  }
  await send({
    type: 'settings',
    patch: {
      javaResolvers: !nativeOnly,
      autoSwitch: false,
      downloadSwitch: false,
      skipFailed: false,
      preload: false,
      downloadLyrics: report.downloadLyrics,
      connectionRetries: recovery ? 2 : 0,
      playQuality: 128000,
      downloadQuality: report.downloadQuality,
      mvQuality,
      mvDownloadQuality: mvQuality,
      mediaTimeout: compare ? 30 : 15
    }
  })
  const prefs = (await read()).prefs
  assert.ok(
    prefs.javaResolvers === !nativeOnly && !prefs.autoSwitch && !prefs.downloadSwitch && !prefs.skipFailed
  )
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
  }, folder)
  await send({ type: 'chooseFolder' })
  await send({ type: 'chooseVideoFolder' })
  const settings = await read()
  assert.equal(settings.downloadDestination, basename(folder))
  assert.equal(settings.videoDestination, basename(folder))
  const sample = async (source, route) => {
    if (route === 'saved') return Object.values((await read()).tracks).filter((t) => t.source === source)
    const get = (kind, term = '') =>
      w.evaluate(
        ([kind, term, source]) => window.light.discover(kind, term, 1, source),
        [kind, term, source]
      )
    if (route === 'linked' || route === 'linkedNew') {
      const songs =
        route === 'linkedNew'
          ? (await get('new')).songs
          : await w.evaluate((source) => window.light.search('周杰伦', source, 1), source)
      return songs
        .filter((t) => t.mvId && !t.suggestion)
        .map((t) => ({
          id: source + '-MV-' + createHash('sha256').update(t.mvId).digest('hex'),
          songId: t.id,
          video: true,
          source
        }))
    }
    if (source === 'MG') {
      // Fixed recordings, independent of today's catalogue order. Never test
      // another edition when the selected row has disappeared.
      const fixtures = new Map([
        ['qili', ['playlistId', '233754996', '60054701934']],
        ['qing', ['playlistId', '233754996', '60054701923']],
        ['control', ['new', '', '6005754SH8Y']],
        ['qiliMV', ['mv', '七里香', '600906000000389794']],
        ['qingMV', ['mv', '晴天', '600906000000388230']],
        ['starMV', ['mv', '周杰伦', '600906000000423829']],
        ['concertMV', ['mv', '周杰伦', '600906000000396099']]
      ])
      const fixture = fixtures.get(route)
      if (fixture) {
        const [kind, term, id] = fixture
        const prefix = kind === 'mv' ? 'MG-MV-' : 'MG-'
        const key = prefix + createHash('sha256').update(id).digest('hex')
        return (await get(kind, term)).songs.filter((t) => t.id === key)
      }
    }
    const related = await recommendationTracks(get, source, route)
    if (related) return related
    if (route === 'search' || route === 'instrumental')
      return w.evaluate(
        ([k, term]) => window.light.search(term, k, 1),
        [source, route === 'instrumental' ? '轻音乐' : '夜曲']
      )
    if (route.startsWith('user') || route === 'authorHot') return profileTracks(get, source, route)
    if (route === 'artistMV') {
      const artist = (await get('singers')).items[0]
      return artist ? (await get('artistVideosId', artist.id)).songs : []
    }
    const page = await get(route, route === 'mv' ? '夜曲' : route === 'programSearch' ? '音乐' : '')
    if (['recommended', 'newAlbum', 'hotRadio', 'newRadio'].includes(route) && page.items.length) {
      const card = page.items[0]
      return (
        await get(
          { recommended: 'playlistId', newAlbum: 'albumId', hotRadio: 'radioId', newRadio: 'radioId' }[
            route
          ],
          card.id
        )
      ).songs
    }
    return page.songs
  }
  const message = (x) =>
    typeof x === 'string' && x.length < 110 && !/[\\/]|https?:|\d{7,}/i.test(x) ? x : 'unavailable'
  async function decode(t, local = false) {
    const before = (await read()).session
    const error = await send(
      local
        ? { type: 'playDownload', id: t.id }
        : t.songId
          ? { type: 'playMv', id: t.songId }
          : { type: 'play', ids: [t.id] }
    )
    if (error) return { error: message(error) }
    let peak = 0,
      prev,
      advancing = false,
      lastError
    for (let i = 0; i < (compare ? 110 : 60); i++) {
      await w.waitForTimeout(320)
      const p = await w.evaluate(async () => {
        const s = await window.light.initial()
        const id = s.queue.find((x) => x.key === s.current)?.id
        const v = document.querySelector('video')
        const d = document.querySelector('#audio-system')?.dataset
        return {
          id,
          source: s.tracks[id]?.source,
          session: s.session,
          actual: s.actualSource,
          via: s.embeddedSource,
          playing: s.playing,
          error: s.error,
          clock: Number(d?.clock),
          meters: Number(d?.session),
          peak: Number(d?.peak),
          width: v?.videoWidth,
          height: v?.videoHeight,
          duration: v?.duration,
          frames: v?.getVideoPlaybackQuality?.().totalVideoFrames
        }
      })
      if (p.session === before) continue
      if (p.error && !p.playing) return { error: message(p.error) }
      if (p.meters !== p.session) continue
      if (p.actual || (local ? p.source || p.id === t.id || !p.id : p.id !== t.id || p.source !== t.source))
        return { error: 'unexpected source' }
      peak = Math.max(peak, p.peak || 0)
      if (prev != null && p.clock > prev + 0.08) advancing = true
      prev = p.clock
      if (p.error) lastError = message(p.error)
      const goodVideo = !t.video || (p.width > 0 && p.height > 0 && p.frames > 0)
      const ready =
        mvQuality === 1080 && t.video
          ? p.clock >= 3 && (peak > 0 || p.clock > 10)
          : p.clock >= 2 && (peak > 0 || t.video)
      if (p.playing && !p.error && ready && advancing && goodVideo) {
        await send({ type: 'toggle' })
        return {
          seconds: p.clock,
          peak,
          via: local ? 'local' : p.via || t.source,
          ...(t.video ? { width: p.width, height: p.height, frames: p.frames, duration: p.duration } : {})
        }
      }
    }
    if ((await read()).playing) await send({ type: 'toggle' })
    return { error: lastError || 'decode timeout' }
  }
  async function save(t, match = false) {
    // Mirror the ordinary music menu. Catalogue hints alone must never
    // redirect a request to the explicit alternate action.
    if (!match && t.noDownload && (t.video || t.songId || !t.artist || ['ME', 'XM'].includes(t.source)))
      return { error: 'download disabled' }
    const result = await send(
      t.songId
        ? { type: 'downloadMv', id: t.songId }
        : { type: match ? 'downloadAlternative' : 'download', id: t.id }
    )
    if (result) return { error: message(result) }
    for (let i = 0; i < 1500; i++) {
      await w.waitForTimeout(400)
      const j = await w.evaluate(
        async (id) => (await window.light.initial()).jobs.find((job) => job.id === id),
        t.id
      )
      if (t.songId && !j && i > 8) return { error: 'no matching video job' }
      if (!j || ['等待中', '下载中'].includes(j.state)) {
        if (i % 75 === 74) console.log(t.source, 'transfer', j?.bytes || 0, j?.total || 0)
        continue
      }
      if (j.state !== '已完成') return { error: message(j.reason || j.state) }
      if (!j.fileName || basename(j.fileName) !== j.fileName) return { error: 'missing file' }
      const path = join(folder, j.fileName)
      if (!existsSync(path) || statSync(path).size !== j.bytes || j.bytes !== j.total || j.bytes <= 0)
        return { error: 'incomplete file' }
      const reopened = await decode(t, true)
      let tags
      if (!t.video && !t.songId) {
        try {
          const { common } = await parseFile(path)
          tags = {
            title: common.title === t.title,
            artist: common.artist === t.artist,
            album: t.album ? common.album === t.album : null,
            cover: !!common.picture?.length,
            warning: !!j.tagWarning
          }
        } catch {
          tags = { error: 'unreadable metadata' }
        }
      }
      const fingerprint = files && !match ? await files.audioFingerprint(path) : undefined
      return {
        ...(fingerprint && { fingerprint }),
        ...(tags && { tags }),
        bytes: j.bytes,
        format: j.format,
        lyrics: j.lyricFormat,
        via: j.actualSource,
        reopened,
        ...(reopened.error ? { error: 'local decode failed' } : {})
      }
    }
    await send({ type: 'cancel', id: t.id })
    return { error: 'transfer timeout' }
  }
  for (const key of targets) {
    const [source, spec] = key.split(':')
    const [route, start] = spec.split('@')
    const row = (report.results[key] = { attempts: 0 })
    if (compare) {
      const tracks = (await read()).tracks
      row.samples = []
      for (const { t, row: info } of samples[key]) {
        const track = tracks[t.id]
        const record = { ...info }
        row.samples.push(record)
        if (!track) {
          record.error = 'unavailable in library'
          continue
        }
        try {
          row.attempts++
          if (!downloadFirst) record.play = await decode(track)
          record.download = await save(track)
          if (downloadFirst) record.play = await decode(track)
          if (reference) {
            record.javaDownload = reference.get(t.id)
            record.sameFile =
              !!record.javaDownload?.sha256 &&
              !record.javaDownload.error &&
              record.javaDownload.sha256 === record.download.fingerprint?.sha256
            record.sameAudio =
              record.sameFile ||
              (!!record.javaDownload?.audio &&
                !record.javaDownload.error &&
                record.javaDownload.audio === record.download.fingerprint?.audio)
          }
          if (
            !compareFiles &&
            recovery &&
            record.play?.seconds &&
            !track.video &&
            record.download.error &&
            !record.download.bytes
          ) {
            record.alternative = await save(track, true)
          }
        } catch (e) {
          record.error = message(e.message)
        }
        if (record.play?.seconds && record.download?.reopened?.seconds) break
      }
      if (!row.samples.length) row.error = 'no catalogue sample'
      if (
        row.error ||
        row.samples.some(
          (r) =>
            !r.java ||
            r.java === 'no-result' ||
            (compareFiles && (!r.sameAudio || !r.play?.seconds || !r.download?.reopened?.seconds)) ||
            r.error ||
            (/^https?$/.test(r.java) && !r.play?.seconds) ||
            (r.download?.bytes && !r.download.reopened?.seconds) ||
            (r.alternative?.bytes && !r.alternative.reopened?.seconds)
        )
      )
        process.exitCode = 1
      console.log(key, JSON.stringify(row))
      writeFileSync(dest, JSON.stringify(report, null, 2) + '\n')
      continue
    }
    try {
      const items = await sample(source, route)
      row.entries = items.length
      const list = (start ? items.slice(Number(start) - 1, Number(start)) : items).filter(
        (t) => t.source === source && !t.restricted && !t.suggestion
      )
      if (!list.length) row.error = items.length ? 'no eligible items' : 'empty list'
      const first = list.find((t) => !t.noDownload)
      const choices = [...new Set([first, ...list].filter(Boolean))].slice(0, 3)
      for (const t of choices) {
        row.attempts++
        const index = items.indexOf(t) + 1
        if (!row.play?.seconds) row.play = { index, ...(await decode(t)) }
        if (!row.download?.bytes && !(t.noDownload && row.download))
          row.download = { index, ...(await save(t)) }
        if ((row.play.seconds && (row.download.bytes || !first)) || JSON.stringify(row).includes('频繁'))
          break
      }
    } catch (e) {
      row.error = message(e.message)
    }
    console.log(key, JSON.stringify(row))
    writeFileSync(dest, JSON.stringify(report, null, 2) + '\n')
  }
} finally {
  await app.close()
  if (dirname(profile) === resolve(tmpdir()) && basename(profile).startsWith('LightMusic-verify-'))
    rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 300 })
}

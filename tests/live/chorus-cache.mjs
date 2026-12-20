// Opt-in, networked. Temporary playback cache only, no saving tracks or URLs.
import { calibration } from '../helpers/chorus-calibration.mjs'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { createServer } from 'vite'
import {
  interval,
  reportAudio,
  benchmarkSet,
  phraseSet,
  timingSet,
  precisionSet,
  dynamicsSet,
  contextSet
} from '../helpers/chorus-metrics.mjs'
if (!process.argv.includes('--playback-cache'))
  throw Error('Pass --playback-cache to fetch ordinary playback streams into an isolated temporary cache.')
const sourceFilter = process.argv.find((arg) => arg.startsWith('--source='))?.slice(9)
const ids = process.argv.filter((a) => a.startsWith('--id=')).map((a) => a.slice(5))
const group = process.argv.find((a) => a.startsWith('--group='))?.slice(8)
const data = benchmarkSet()
const fitting = process.argv.includes('--calibrate')
if (fitting)
  assert.ok(
    data === dynamicsSet &&
      !sourceFilter &&
      !ids.length &&
      !group &&
      !process.argv.includes('--new-artists'),
    'Calibration requires --dynamics without any filters'
  )
const recordings = data.filter(
  (s) =>
    (!group || s.group === group) &&
    (!process.argv.includes('--new-artists') || s.newArtist) &&
    (!sourceFilter || s.source === sourceFilter) &&
    (!ids.length || ids.includes(s.id))
)
assert.ok(recordings.length, 'Unknown recording filter')
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const mod = (f) => dev.ssrLoadModule('/src/' + f + '.ts')

async function kuwoById(id, signal) {
  if (!/^[1-9]\d{0,22}$/.test(id)) return []
  const { request } = await mod('services/search/sourceSearch')
  const { kwSong } = await mod('services/catalogue/catalogue')
  const data = await request(
    'https://wapi.kuwo.cn/api/www/music/musicInfo?mid=' + id + '&httpsStatus=1',
    signal
  )
  const t = data?.data
  if (String(t?.rid ?? t?.musicrid).replace(/^MUSIC_/, '') !== id) return []
  return [kwSong({ ...t, id })].flat()
}

async function byId(id, signal) {
  if (!/^[1-9]\d{0,22}$/.test(id)) return []
  const { request } = await mod('services/search/sourceSearch')
  const { decode } = await mod('services/sources/nc/search')
  const result = await request(
    'https://music.163.com/api/v3/song/detail?c=' + encodeURIComponent(JSON.stringify([{ id }])),
    signal
  )
  return decode({ result })
}
const dir = mkdtempSync(join(tmpdir(), 'lightmusic-chorus-'))
try {
  const { sourceAdapter } = await mod('services/sources/registry')
  const { miguInfo } = await mod('services/catalogue/miguInfo')
  const { miguTrack } = await mod('services/sources/mg/browse')
  const { stream } = await mod('services/online')
  const { AudioCache, readAhead, MiB } = await mod('main/playback/mediaBuffer')
  const { decodeChorus } = await mod('main/playback/chorusAnalysis')
  const { scanPcm } = await mod('core/chorusScan')
  const { lyricRepeats, estimatedChorus, ChorusAudio } = await mod('core/chorus')
  const { parseLyric } = await mod('core/lyrics')
  const { empty } = await mod('shared/model')
  const { playbackRestricted } = await mod('shared/access')
  const training = fitting ? calibration(await mod('core/chorusTiming')) : undefined
  const buffer = new AudioCache(dir)
  const prefs = { ...empty().prefs, diskCache: true, playQuality: 128000 }
  const rows = []
  for (const item of recordings) {
    const { source, id, query } = item
    const a = sourceAdapter(source)
    try {
      // For a fixed Migu ID the normal detail endpoint identifies the
      // recording directly, even when keyword search times out. Apply
      // the same duration, availability and cache checks to both paths.
      const lookup = AbortSignal.timeout(8000)
      let songs =
        source === 'MG' && ids.length
          ? miguTrack(await miguInfo(id, lookup))
          : await a.search(query, 1, lookup)
      // Search rankings can drift. Keep the same recording by ID.
      if (source === 'KW' && !songs.some((s) => String(s.remote?.id) === id))
        songs = await kuwoById(id, AbortSignal.timeout(8000))
      if (source === 'NC' && !songs.some((s) => String(s.remote?.id) === id))
        songs = await byId(id, AbortSignal.timeout(8000))
      // Match the same release. Never substitute a new top search hit.
      for (const song of songs
        .filter((s) => String(s.remote?.id) === id && Math.abs(s.duration - item.duration) <= 2)
        .slice(0, 1)) {
        if (
          playbackRestricted(song) ||
          song.noDownload ||
          song.duration < 100 ||
          song.duration > 450 ||
          !song.duration
        )
          continue
        const key = buffer.key(song, prefs)
        if (!key) continue
        const signal = AbortSignal.timeout(20000)
        let stage = 'reference'
        try {
          const reference = interval((await a.songSections(song, signal)).find((p) => p.kind === item.kind))
          if (!reference) continue
          stage = 'stream'
          const res = await stream(song, null, signal, 128000)
          const writer = await buffer.begin(key, res, 'test')
          if (!writer) {
            await res.body?.cancel()
            console.log(source, 'no complete cache')
            continue
          }
          const pending = buffer.completeFile(key, signal)
          stage = 'buffer'
          const reader = readAhead(res.body, MiB, writer).getReader()
          while (!(await reader.read()).done) {}
          const file = await pending
          if (!file) continue
          assert.deepEqual(await buffer.completeFile(key, signal), file)
          assert.equal(buffer.metrics().hits, 0)
          stage = 'decode'
          const then = Date.now()
          const pcm = await decodeChorus(resolve('resources'), dir, file, song.duration, signal)
          if (!pcm) {
            console.log(source, 'unsupported', song.duration, file.size)
            continue
          }
          const scan = scanPcm(pcm),
            audio = new ChorusAudio(scan)
          const elapsed = Date.now() - then
          // Keep optional lyric fetches out of the full-stream measurement.
          // A failed lyric request still permits an audio-only comparison.
          stage = 'lyrics'
          const lines = parseLyric((await a.lyrics(song, signal).catch(() => undefined))?.lyric ?? '')
          const candidates = lyricRepeats(lines, song.duration),
            early = estimatedChorus(candidates, audio)
          const current = interval(early[0])
          if (training) {
            // Exclude display timing from the input to its own calibration.
            const raw = new ChorusAudio({ frames: scan.frames, sections: scan.anchors })
            training.collect(
              item.reference,
              scan.frames,
              candidates.rows,
              scan.anchors,
              estimatedChorus(candidates, raw)
            )
          }
          rows.push({
            ...item,
            reference,
            current,
            lyrics: interval(estimatedChorus(candidates)[0]),
            audio: interval(scan.sections[0]),
            audioReturns: scan.sections.slice(1).map(interval),
            currentReturns: early.slice(1).map(interval)
          })
          console.log(source, id, elapsed, 'ms', reference, current, early[0]?.estimate)
          break
        } catch (e) {
          if (e instanceof assert.AssertionError) throw e
          console.log(source, id, stage, e.name)
        } finally {
          buffer.clear()
        }
      }
    } catch (e) {
      if (e instanceof assert.AssertionError) throw e
      console.log(source, id, e.name)
    }
  }
  console.log('Verified', rows.length, '/', recordings.length)
  const missing = recordings.filter((s) => !rows.some((r) => s.source === r.source && s.id === r.id))
  if (missing.length) console.log('Unavailable', missing.map((s) => s.source + ' ' + s.id).join(', '))
  // Track changes in the actual streams separately from changes in
  // metadata or lyrics. Compare at the precision of the saved report.
  const ms = (range) => range?.map((t) => (t === null ? null : Math.round(t * 1000))).join(',') ?? ''
  for (const field of ['reference', 'audio', 'current']) {
    const changed = rows.filter((r) => {
      const expected = recordings.find((s) => s.source === r.source && s.id === r.id)
      return ms(r[field]) !== ms(expected[field])
    })
    console.log('Changed', field, changed.length, changed.map((r) => r.source + ' ' + r.id).join(', '))
  }
  if (training) {
    assert.equal(rows.length, dynamicsSet.length, 'Incomplete calibration set')
    console.log('Calibration counts', training.counts())
    console.log('Timing coefficients', JSON.stringify(training.fit()))
  }
  if ([phraseSet, timingSet, precisionSet, dynamicsSet, contextSet].includes(data))
    for (const field of ['audioReturns', 'currentReturns']) {
      const changed = rows.filter((r) => {
        const expected = recordings.find((s) => s.source === r.source && s.id === r.id)
        return r[field].map(ms).join('|') !== (expected[field] ?? []).map(ms).join('|')
      })
      console.log('Changed', field, changed.length, changed.map((r) => r.source + ' ' + r.id).join(', '))
    }
  reportAudio(rows)
  assert.ok(rows.length > 0)
} finally {
  await dev.close()
  rmSync(dir, { recursive: true, force: true })
}

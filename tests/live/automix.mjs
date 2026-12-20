// Opt in only. Use the same media policies and temporary playback cache as the app.
import { createRequire } from 'node:module'
import { parseFile } from 'music-metadata'
import { createServer } from 'vite'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const server = () =>
  createServer({
    configFile: false,
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true }
  })
// Offline comparison on complete temporary cache entries. No audio or lyrics in the output.
export async function matrix(rows, dir, models = process.env.LIGHTMUSIC_TEST_MIX_DIR) {
  const dev = await server()
  const mod = (f) => dev.ssrLoadModule('/src/' + f + '.ts')
  try {
    const { decodeChorus } = await mod('main/playback/chorusAnalysis')
    const { analyzeMix } = await mod('core/mixAnalysis')
    const { enhanceMix } = await mod('services/mixModels')
    const { defaults } = await mod('shared/model')
    const { addLyrics, planAutoMix } = await mod('core/autoMix')
    const { parseLyric } = await mod('core/lyrics')
    const features = []
    for (const row of new Map(rows.map((r) => [r.id, r])).values()) {
      const pcm = await decodeChorus(
        resolve('resources'),
        dir,
        { path: row.path },
        row.duration,
        AbortSignal.timeout(25000),
        22050
      )
      if (!pcm) throw Error('Incomplete recording ' + row.source)
      const samples = Float32Array.from(pcm, (x) => x / 32768)
      const dsp = analyzeMix(samples, 22050)
      const beat = structuredClone(dsp)
      if (models)
        await enhanceMix(
          beat,
          samples,
          pcm,
          1,
          models,
          [true, false, false],
          () => {},
          undefined,
          2,
          createRequire(import.meta.url).resolve('onnxruntime-node')
        )
      const lines = parseLyric(row.lyric)
      features.push({
        title: row.title.trim(),
        dsp: addLyrics(dsp, lines, row.title),
        beat: addLyrics(beat, lines, row.title)
      })
    }
    for (const mode of models ? ['dsp', 'beat'] : ['dsp']) {
      let pairs = 0,
        missing = 0,
        quiet = 0,
        voices = 0,
        sync = 0,
        sparse = 0
      const errors = []
      for (const left of features)
        for (const right of features) {
          const a = left[mode],
            b = right[mode]
          if (left.title === right.title || Math.abs(a.duration - b.duration) < 0.07) continue
          pairs++
          const p = planAutoMix(a, b, defaults)
          if (!p) {
            missing++
            continue
          }
          const { exit, entry, rate, seconds } = p
          let silent = 0,
            longest = (b.head - entry) / rate - seconds,
            sung = 0
          for (let t = 0; t < seconds; t += 0.05) {
            const x = Math.floor((exit + t) * 10),
              y = Math.floor((entry + t * rate) * 10)
            silent = a.levels[x] < -65 && b.levels[y] < -65 ? silent + 0.05 : 0
            longest = Math.max(longest, silent)
            if (a.vocals[x] > 0.6 && b.vocals[y] > 0.6) sung += 0.05
          }
          if (longest > 0.25) quiet++
          if (sung > 0.25) voices++
          if (!['beat', 'bars', 'beats'].includes(p.kind)) continue
          sync++
          const window = (t) => t >= exit - 0.05 && t <= exit + seconds + 0.05
          const x = (left.beat.beatTimes || []).filter(window)
          const y = (right.beat.beatTimes || []).map((t) => exit + (t - entry) / rate).filter(window)
          const [short, long] = x.length < y.length ? [x, y] : [y, x]
          let count = 0
          for (const t of short) {
            if (t < long[0] - 0.06 || t > long.at(-1) + 0.06) continue
            errors.push(Math.min(...long.map((z) => Math.abs(z - t))))
            count++
          }
          if (count < 3) sparse++
        }
      errors.sort((a, b) => a - b)
      const ms = (q) => (errors.length ? Math.round(1000 * errors[Math.floor(q * errors.length)]) : null)
      console.log({
        mode,
        tracks: features.length,
        pairs,
        missing,
        quiet,
        voices,
        sync,
        sparse,
        samples: errors.length,
        medianMs: ms(0.5),
        p95Ms: ms(0.95)
      })
    }
  } finally {
    await dev.close()
  }
}

export async function acquire(dir, limit = 3, only = [], report = () => {}, custom = []) {
  const dev = await server()
  const mod = (f) => dev.ssrLoadModule('/src/' + f + '.ts')
  try {
    const { discover } = await mod('services/catalogue/discover')
    const { search, stream } = await mod('services/online')
    const { sourceAdapter } = await mod('services/sources/registry')
    const { AudioCache, readAhead, MiB } = await mod('main/playback/mediaBuffer')
    const { decodeChorus } = await mod('main/playback/chorusAnalysis')
    const { parseLyric } = await mod('core/lyrics')
    const { empty } = await mod('shared/model')
    const { songChannels, programOnly, firstParty } = await mod('shared/sources')
    const { playbackRestricted } = await mod('shared/access')
    const queue = [...songChannels, ...programOnly, 'FA', 'LZ'].filter(
      (x) => firstParty.includes(x) && (!only.length || only.includes(x))
    )
    const prefs = { ...empty().prefs, playQuality: 128000, diskCache: true }
    const rows = [],
      outcomes = {}
    const buffer = new AudioCache(dir)
    buffer.setLimit(1024)
    async function worker() {
      while (queue.length) {
        const source = queue.shift()
        const record = (outcomes[source] = { searched: 0, tried: 0, complete: 0, errors: {} })
        const seen = new Set()
        const queries = custom.length
          ? custom
          : source === 'LZ'
            ? ['南京', '米店', '梵高先生']
            : source === 'FA'
              ? ['发姐', '童话', '告白气球']
              : source === 'XM' || source === 'ME'
                ? ['钢琴曲', '吉他', '纯音乐']
                : ['夜曲', '遇见', '突然好想你', '晴天']
        for (const query of queries) {
          if (record.complete >= limit || record.tried >= 10) break
          let why = ''
          const lookup = async () => {
            const time = () => AbortSignal.timeout(12000)
            if (source === 'LZ') {
              const list = await discover('newAlbum', '', 1, time(), source)
              const id = list.items[queries.indexOf(query)]?.id
              return id ? (await discover('albumId', id, 1, time(), source)).songs : []
            }
            if (source === 'FS' && queries.indexOf(query) > 0)
              return (await discover('new', '', 1, time(), source)).songs
            return search(query, source, 1, time(), () => {
              why = 'search'
            })
          }
          const tracks = await lookup().catch(() => [])
          record.searched += tracks.length
          let attempts = 0
          for (const t of tracks) {
            if (
              t.video ||
              t.source !== source ||
              playbackRestricted(t) ||
              t.noDownload ||
              (t.duration && (t.duration < 55 || t.duration > 430)) ||
              seen.has(t.id)
            )
              continue
            if (record.complete >= limit || attempts >= 3 || record.tried >= 10) break
            const key = buffer.key(t, prefs)
            if (!key) continue
            seen.add(t.id)
            attempts++
            record.tried++
            const timeout = AbortSignal.timeout(42000)
            let stage = 'stream'
            try {
              const r = await stream(t, null, timeout, 128000)
              stage = 'partial'
              const writer = await buffer.begin(key, r, 'test')
              if (!writer) {
                await r.body?.cancel()
                throw Error()
              }
              const pending = buffer.completeFile(key, timeout)
              stage = 'cache'
              const reader = readAhead(r.body, MiB, writer).getReader()
              while (!(await reader.read()).done) {}
              const file = await pending
              if (!file) throw Error()
              stage = 'decode'
              const duration =
                t.duration ||
                (await parseFile(file.path, { duration: true, skipCovers: true })).format.duration
              if (!duration || duration < 55 || duration > 430) throw Error()
              const pcm = await decodeChorus(resolve('resources'), dir, file, duration, timeout, 22050)
              if (!pcm) throw Error()
              const response = await sourceAdapter(source)
                .lyrics?.(t, AbortSignal.timeout(5500))
                .catch(() => undefined)
              const lyric = (response?.lyric || '').slice(0, 150000)
              const row = {
                source,
                id: t.id,
                title: t.title,
                artist: t.artist,
                album: t.album,
                format: t.format,
                duration: pcm.length / 22050,
                path: file.path,
                lyric
              }
              record.complete++
              rows.push(row)
              console.log(
                'complete',
                source,
                t.title,
                t.artist,
                row.duration.toFixed(1),
                parseLyric(lyric).filter((x) => x.time >= 0).length
              )
              report(rows, outcomes)
              break
            } catch {
              why = timeout.aborted ? 'timeout' : stage
              record.errors[why] = (record.errors[why] || 0) + 1
            }
          }
        }
        console.log(source, JSON.stringify(record))
        report(rows, outcomes)
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker))
    return { rows, outcomes }
  } finally {
    await dev.close()
  }
}

if (process.argv[1] && import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) {
  const dir = mkdtempSync(join(tmpdir(), 'lm-real-mix-'))
  try {
    const args = process.argv.slice(2)
    const { rows, outcomes } = await acquire(
      dir,
      3,
      args.filter((v) => !v.startsWith('--'))
    )
    console.log(JSON.stringify(outcomes))
    if (!rows.length) throw Error('No complete audio')
    if (args.includes('--matrix')) await matrix(rows, dir)
    if (args.includes('--replay')) {
      const { replay } = await import('../helpers/automix-replay.mjs')
      const representatives = Object.values(outcomes)
        .filter((o) => o.complete)
        .map((o) => rows.findIndex((r) => outcomes[r.source] === o))
      if (representatives.length < 2) throw Error('Need complete tracks from two sources')
      const pairs = representatives.map((i, k) => [i, representatives[(k + 1) % representatives.length]])
      await replay(rows, pairs, process.env.LIGHTMUSIC_TEST_MIX_DIR)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

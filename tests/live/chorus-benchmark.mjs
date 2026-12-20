// Compare against fresh marks with no network audio requests. --saved
// recomputes every metric on the frozen recording set without any network.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import {
  interval,
  report,
  lyricSet,
  recordings,
  reportAudio,
  benchmarkSet
} from '../helpers/chorus-metrics.mjs'
const methods = ['previous', 'current']
if (process.argv.includes('--saved')) {
  if (!process.argv.includes('--historical')) {
    const data = benchmarkSet()
    const group = process.argv.find((arg) => arg.startsWith('--group='))?.slice(8)
    const source = process.argv.find((arg) => arg.startsWith('--source='))?.slice(9)
    const seen = process.argv.includes('--new-queries')
      ? new Set(data.filter((s) => s.group === 'baseline').map((s) => s.query))
      : undefined
    const rows = data.filter(
      (s) =>
        (!group || s.group === group) &&
        (!source || s.source === source) &&
        (!seen || (s.group === 'holdout' && !!s.query && !seen.has(s.query))) &&
        (!process.argv.includes('--new-artists') || s.newArtist)
    )
    assert.ok(rows.length, 'Unknown recording group')
    reportAudio(rows)
  } else {
    report('lyrics', lyricSet, methods)
    report('recordings', recordings, ['previousLyrics', 'lyrics', 'previousAudio', 'audio', ...methods])
    for (const group of ['original', 'additional', 'holdout'])
      report(
        group,
        recordings.filter((s) => s.group === group),
        methods
      )
  }
} else {
  const dev = await createServer({
    configFile: false,
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true }
  })
  try {
    const { sourceAdapter } = await dev.ssrLoadModule('/src/services/sources/registry.ts')
    const { parseLyric } = await dev.ssrLoadModule('/src/core/lyrics.ts')
    const { lyricRepeats, estimatedChorus } = await dev.ssrLoadModule('/src/core/chorus.ts')
    async function check(item) {
      const { source, id, duration } = item
      const adapter = sourceAdapter(source)
      const song = { source, remote: { id }, title: 'Sample', artist: '', album: '', duration }
      const signal = AbortSignal.timeout(12000)
      try {
        const lines = parseLyric((await adapter.lyrics(song, signal))?.lyric ?? '')
        const current = interval(estimatedChorus(lyricRepeats(lines, duration))[0])
        const reference = interval(
          (await adapter.songSections(song, signal)).find((p) => p.kind === 'chorus')
        )
        if (lines.length && reference) return { ...item, current, reference }
        console.log('Missing data', source, id)
      } catch (e) {
        console.log(source, id, e.name)
      }
    }
    const rows = []
    for (let i = 0; i < lyricSet.length; i += 2)
      rows.push(...(await Promise.all(lyricSet.slice(i, i + 2).map(check))).filter(Boolean))
    console.log('Matched recordings', rows.length, '/', lyricSet.length)
    assert.ok(rows.length)
    report('lyrics', rows, methods)
  } finally {
    await dev.close()
  }
}

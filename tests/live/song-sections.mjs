// No playback requests. --compare also reads public timed lyrics in memory.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const { sourceAdapter } = await dev.ssrLoadModule('/src/services/sources/registry.ts')
  const cases = [
    ['MG', { id: '60054701923' }, 270, 'chorus', 84.099],
    ['HF', { id: '26784' }, 0, 'chorus', 36.244, 83.12],
    ['GG', { id: '44392' }, 0, 'chorus', 49.141, 83.085],
    ['NC', { id: '186016' }, 269, 'chorus', 84.498, 142.301],
    ['KG', { hash: 'B3A52A7A958BF0AED0EBFBA2E9A818B7' }, 269, 'climax', 84.17, 142.17],
    ['KW', { id: '228908' }, 269, 'chorus', 84.346, 142.843],
    ['QQ', { id: '0039MnYb0qxYhV' }, 269, 'no-audition'],
    ['QS', { id: '7676337516358617115' }, 237.336, 'chorus', 70.272]
  ]
  await Promise.all(
    cases.map(async ([source, remote, duration, kind, start, end]) => {
      const adapter = sourceAdapter(source)
      if (!adapter) return console.log(source, 'not installed')
      try {
        const parts = await adapter.songSections(
          { source, remote, duration, title: 'Sample', artist: '', album: '' },
          AbortSignal.timeout(4000)
        )
        console.log(source, parts)
        assert.ok(parts.every((part) => ['chorus', 'climax', 'vocal'].includes(part.kind)))
        if (kind === 'no-audition') {
          // This recording has only a listening range and no musical markers.
          assert.deepEqual(parts, [])
          return
        }
        assert.ok(
          parts.some(
            (part) =>
              part.kind === kind &&
              Math.abs(part.start - start) < 1 &&
              (end === undefined ? part.end === undefined : Math.abs(part.end - end) < 1)
          )
        )
      } catch (error) {
        process.exitCode = 1
        console.error(source, error.name, error.cause?.code || '')
      }
    })
  )
  // Hide the reference time from the estimator. These are source recordings,
  // including different releases of the same song, not a representative corpus.
  if (process.argv.includes('--compare')) {
    const { parseLyric } = await dev.ssrLoadModule('/src/core/lyrics.ts')
    const { lyricRepeats, estimatedChorus } = await dev.ssrLoadModule('/src/core/chorus.ts')
    let total = 0,
      close = 0
    for (const [source, id, duration] of [
      ['MG', '60054701923', 270],
      ['NC', '186016', 269],
      ['KW', '228908', 269],
      ['MG', '60054704101', 249],
      ['MG', '60054704576', 299],
      ['MG', '69098904497', 250],
      ['MG', '60054704537', 151],
      ['MG', '69088600765', 299],
      ['NC', '186018', 315.018],
      ['NC', '186001', 299]
    ]) {
      const adapter = sourceAdapter(source)
      if (!adapter) continue
      try {
        const signal = AbortSignal.timeout(9000)
        const song = { source, remote: { id }, duration, artist: '', album: '', title: 'Sample' }
        const doc = await adapter.lyrics(song, signal)
        const lines = parseLyric(doc?.lyric ?? '')
        const predicted = estimatedChorus(lyricRepeats(lines, duration))[0]?.start
        const target = (await adapter.songSections(song, signal)).find((p) => p.kind === 'chorus')?.start
        console.log(source, id, { target, predicted })
        if (target == null || !lines.length) continue
        total++
        if (predicted != null && Math.abs(target - predicted) <= 1) close++
      } catch (e) {
        console.error(source, id, e.name)
      }
    }
    console.log('First start within one second', close, '/', total)
    assert.ok(total > 0)
  }
} finally {
  await dev.close()
}

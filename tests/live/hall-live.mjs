import '../helpers/test-output.mjs'
import { createServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const load = (name) => server.ssrLoadModule('/src/services/' + name + '.ts')
  const { discover } = await load('discover')
  const { boundMv } = await load('mvBinding')
  const { sourcesFor } = await server.ssrLoadModule('/src/shared/catalogue.ts')
  const report = {
    version: JSON.parse(readFileSync('package.json', 'utf8')).version,
    at: new Date().toISOString(),
    results: {}
  }
  const home = [
    'rank',
    'recommended',
    'hot',
    'rising',
    'hotSongs',
    'new',
    'newAlbum',
    'singers',
    'newRadio',
    'hotRadio',
    'program',
    'mvTop',
    'allPlaylists'
  ]
  const filter = process.argv.includes('--tags')
  const cases = filter
    ? [
        ['new', '华语'],
        ['newAlbum', '欧美'],
        ['singers', '欧美女'],
        ['mvTop', '欧美'],
        ['hot', '流行'],
        ['recommended', '华语']
      ]
    : home.map((kind) => [kind, ''])
  for (const [kind, term] of cases) {
    const started = performance.now()
    const result = (report.results[kind] = { registered: sourcesFor(kind), term })
    if (!result.registered.length) continue
    try {
      const page = await discover(kind, term, 1, AbortSignal.timeout(16000), 'ALL')
      result.ms = Math.round(performance.now() - started)
      result.bySource = {}
      for (const record of [...page.items, ...page.songs]) {
        const source = record.source
        result.bySource[source] = (result.bySource[source] || 0) + 1
      }
      result.rows = page.items.length + page.songs.length
      result.linked = page.songs.filter((t) => boundMv(t)).length
      result.failed = page.failed || []
      result.more = page.more
    } catch (e) {
      result.error = e.name === 'TimeoutError' ? 'timeout' : 'unavailable'
    }
    console.log(kind, result.rows, result.ms, result.failed?.length)
  }
  writeFileSync(
    filter ? '.scratch/runs/reports/hall-tags-check.json' : '.scratch/runs/reports/hall-check.json',
    JSON.stringify(report, null, 2) + '\n'
  )
} finally {
  await server.close()
}

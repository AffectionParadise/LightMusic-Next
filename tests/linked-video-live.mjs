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
  const { discover } = await load('discover'),
    { search } = await load('online')
  const { linkedVideo } = await load('mvDetails'),
    { boundMv } = await load('mvBinding')
  const report = {
    version: JSON.parse(readFileSync('package.json', 'utf8')).version,
    at: new Date().toISOString(),
    results: {}
  }
  const sources = ['NC', 'KG', 'QQ', 'KW']
  const issue = (e) =>
    e.detail ||
    (/timeout|abort/i.test(e.name) ? 'timeout' : /^HTTP \d{3}$/.test(e.message) ? e.message : 'unavailable')
  async function run(source) {
    const entry = (report.results[source] = {})
    for (const route of ['search', 'hotSongs', 'new', 'recommended', 'newAlbum', 'singers']) {
      if (route === 'newAlbum' && source === 'KW') continue
      const signal = AbortSignal.timeout(15000)
      const get = (kind, term = '') => discover(kind, term, 1, signal, source)
      const result = (entry[route] = {})
      try {
        let songs
        if (route === 'search') songs = await search('周杰伦', source, 1, signal)
        else {
          const page = await get(route)
          const kind = { recommended: 'playlistId', newAlbum: 'albumId', singers: 'artistId' }[route]
          songs = kind && page.items.length ? (await get(kind, page.items[0].id)).songs : page.songs
        }
        const bound = songs.filter((t) => boundMv(t))
        result.rows = songs.length
        result.linked = bound.length
        if (route === 'search' || route === 'new') {
          result.samples = []
          for (const t of bound.slice(0, 3)) {
            try {
              const video = await linkedVideo(t, 'play', AbortSignal.timeout(9000))
              if (video.remote?.id !== boundMv(t) || video.id === t.id || !video.video)
                throw Error('mismatch')
              result.samples.push({
                seconds: video.duration,
                cover: !!video.remote?.albumThumbUrl,
                creator: !!video.artist,
                published: !!video.remote?.pubTime,
                views: video.remote?.playCount != null
              })
            } catch (e) {
              result.samples.push({ error: issue(e) })
            }
          }
        }
      } catch (e) {
        result.error = issue(e)
      }
      console.log(source, route, result.linked, result.rows, result.error || '')
    }
  }
  await Promise.all(sources.map(run))
  writeFileSync('docs/linked-video-check.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await server.close()
}

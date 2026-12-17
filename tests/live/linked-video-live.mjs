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
  const { discover } = await load('catalogue/discover'),
    { search, stream } = await load('online')
  const { linkedVideo } = await load('media/mvDetails'),
    { boundMv } = await load('media/mvBinding')
  const report = {
    version: JSON.parse(readFileSync('package.json', 'utf8')).version,
    at: new Date().toISOString(),
    results: {}
  }
  const sources = ['NC', 'KG', 'QQ', 'KW']
  const issue = (e) =>
    e.detail ||
    (/timeout|abort/i.test(e.name) ? 'timeout' : /^HTTP \d{3}$/.test(e.message) ? e.message : 'unavailable')
  async function check(song, purpose) {
    let stage = 'detail'
    try {
      const video = await linkedVideo(song, purpose, AbortSignal.timeout(12000))
      if (video.remote?.id !== boundMv(song) || video.id === song.id || !video.video)
        return { stage, error: 'mismatch' }
      stage = 'media'
      const response = await stream(video, 'bytes=0-8191', AbortSignal.timeout(15000), 720, purpose)
      try {
        const reader = response.body.getReader()
        const prefix = Buffer.alloc(12)
        let used = 0
        try {
          while (used < prefix.length) {
            const { value, done } = await reader.read()
            if (done) break
            used += Buffer.from(value).copy(prefix, used)
          }
        } finally {
          reader.releaseLock()
        }
        const type = response.headers.get('content-type')?.split(';')[0]
        if (!response.ok || type !== 'video/mp4' || prefix.toString('ascii', 4, 8) !== 'ftyp')
          return { stage, error: 'invalid media', status: response.status }
        return {
          status: response.status,
          bytes: Number(response.headers.get('content-range')?.split('/')[1]) || undefined,
          ...(purpose === 'play' && {
            seconds: video.duration,
            cover: !!video.remote?.albumThumbUrl,
            creator: !!video.artist,
            published: !!video.remote?.pubTime,
            views: video.remote?.playCount != null
          })
        }
      } finally {
        await response.body?.cancel().catch(() => {})
      }
    } catch (e) {
      return { stage, error: issue(e) }
    }
  }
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
        result.samples = []
        const limit = route === 'search' || route === 'new' ? 3 : 1
        for (const song of bound.slice(0, limit)) {
          result.samples.push({
            index: bound.indexOf(song) + 1,
            play: await check(song, 'play'),
            download: await check(song, 'download')
          })
        }
      } catch (e) {
        result.error = issue(e)
      }
      console.log(source, route, result.linked, result.rows, result.error || '')
    }
  }
  await Promise.all(sources.map(run))
  writeFileSync('.scratch/runs/reports/linked-video-check.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await server.close()
}

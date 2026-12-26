import { createServer } from 'vite'
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const load = (f) => dev.ssrLoadModule('/src/' + f + '.ts')
const { installedSources, programOnly, sourceManifest } = await load('shared/sources')
const { search, catalogueIssue } = await load('services/online')
const { discover } = await load('services/catalogue/discover')

// Read catalogue metadata only. Do not print search hits, account data or URLs.
let indexed = false
const tasks = installedSources.map((source) => [
  source,
  programOnly.includes(source) ? 'programSearch' : 'search'
])
tasks.push(['HK', 'mvTop'], ['YY', 'mvTop'], ['YY', 'recommended'], ['HF', 'new'], ['HF', 'hotSongs'])
const real = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = new URL(input)
  if (/\.(?:m4a|mp3|flac|mp4|m3u8|aac|wav)$/i.test(url.pathname)) throw Error('catalogue only')
  try {
    const response = await real(input, init)
    if (/\b(?:yinyuetai\.com|haokan\.baidu\.com)$/.test(url.hostname))
      console.log(url.hostname, response.status)
    return response
  } catch (error) {
    if (/\b(?:yinyuetai\.com|haokan\.baidu\.com)$/.test(url.hostname))
      console.log(url.hostname, error.cause?.code || error.name)
    throw error
  }
}
async function worker() {
  while (tasks.length) {
    const [id, kind] = tasks.shift()
    const query = !['search', 'programSearch'].includes(kind)
      ? ''
      : id === 'ME'
        ? '山新'
        : id === 'LZ'
          ? '吉隆坡'
          : '春天'
    let failure = ''
    const signal = AbortSignal.timeout(15000)
    try {
      const d =
        kind === 'search'
          ? {
              songs: await search(query, id, 1, signal, (_, reason) => {
                failure = reason
              })
            }
          : await discover(kind, query, 1, signal, id)
      if (id === 'YY' && kind === 'mvTop' && d.songs.length) {
        const known = d.songs[0]
        const hit = await discover('mv', known.title, 1, AbortSignal.timeout(15000), id)
        indexed = hit.songs.some((t) => t.id === known.id)
        console.log(
          'YY known chart item matched',
          indexed,
          'directory flag',
          !!hit.songs.find((t) => t.id === known.id)?.remote?.catalogueMatch
        )
      }
      console.log(
        id,
        kind,
        sourceManifest(id).playable ? 'media' : 'catalogue',
        d.songs.length,
        d.items?.length || 0,
        failure
      )
    } catch (error) {
      console.log(id, kind, 'failure', failure || catalogueIssue(id, error, signal.aborted))
    }
  }
}
try {
  await Promise.all([worker(), worker(), worker()])
} finally {
  globalThis.fetch = real
  await dev.close()
}
if (!indexed) process.exitCode = 1

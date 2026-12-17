import '../helpers/test-output.mjs'
import { createServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { sampleTracks } from '../helpers/stream-sample.mjs'
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const time = () => AbortSignal.timeout(9500)
const reason = (e) =>
  e.cause?.code ||
  e.detail ||
  (/^(schema( -?\d+)?|restricted|HTTP \d+)$/.test(e.message) ? e.message : e.constructor.name)
const all = ['NC', 'KG', 'QQ', 'KW', 'MG', 'QI', 'QS', 'LZ']
try {
  const { discover } = await dev.ssrLoadModule('/src/services/catalogue/discover.ts')
  const { playbackRestricted } = await dev.ssrLoadModule('/src/shared/access.ts')
  const { qiVideo } = await dev.ssrLoadModule('/src/services/media/qiVideo.ts')
  const online = await dev.ssrLoadModule('/src/services/online.ts')
  const jobs = process.argv.length > 2 ? process.argv.slice(2) : [...all]
  const results = {}
  async function worker() {
    while (jobs.length) {
      const source = jobs.shift()
      const output = (results[source] = {})
      const get = (kind, term = '', n = 1) => discover(kind, term, n, time(), source)
      try {
        const search = source === 'KW' || source === 'QS'
        output.route = search ? 'album' : 'newAlbum'
        const { items } = await get(output.route, search ? '夜曲' : '')
        output.entries = items.length
        const card = items.find((t) => t.source === source && t.kind === 'album')
        if (!card) throw Error('schema')
        const first = await get('albumId', card.id)
        const m = first.album
        if (m)
          output.details = {
            sameId: m.item.id === card.id,
            titleMatch: m.item.name === card.name,
            art: !!m.item.image,
            artist: !!m.item.by,
            artistLink: !!m.ownerId,
            description: !!m.description,
            published: !!m.published,
            company: !!m.company,
            language: !!m.language,
            tags: m.tags.length,
            tracks: m.tracks
          }
        output.total = first.total
        output.more = first.more
        if (first.more === true) {
          try {
            const next = await get('albumId', card.id, 2)
            output.second = next.songs.length
            output.repeatsFirstPage =
              first.songs.length > 0 &&
              first.songs.length === next.songs.length &&
              first.songs.every((x, i) => x.id === next.songs[i].id)
          } catch (e) {
            output.second = reason(e)
          }
        }
        await sampleTracks({
          playbackRestricted,
          qiVideo,
          items: first.songs,
          source,
          time,
          reason,
          output,
          online
        })
      } catch (e) {
        output.error = reason(e)
      }
      console.log(
        source,
        output.details?.titleMatch,
        output.total,
        output.count,
        output.second,
        output.repeatsFirstPage,
        output.play?.bytes || output.play,
        output.download?.bytes || output.download,
        output.error
      )
    }
  }
  await Promise.all(Array.from({ length: 3 }, worker))
  if (process.argv.length === 2)
    writeFileSync(
      '.scratch/runs/reports/album-check.json',
      JSON.stringify(
        {
          checked: new Date().toISOString(),
          version: JSON.parse(readFileSync('package.json', 'utf8')).version,
          sample:
            'First new album per source or first album search hit for 夜曲 (KW and QS). Compare details and page boundaries, read the first bytes only of up to 3 eligible entries (6 for QS). No full media download.',
          results: Object.fromEntries(all.map((k) => [k, results[k]]))
        },
        null,
        2
      ) + '\n'
    )
} finally {
  await dev.close()
}

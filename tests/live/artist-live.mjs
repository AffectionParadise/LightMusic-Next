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
const all = ['NC', 'KG', 'QQ', 'KW', 'MG', 'QI', 'QS', 'ME']
try {
  const { discover } = await dev.ssrLoadModule('/src/services/catalogue/discover.ts')
  const { profileTabs } = await dev.ssrLoadModule('/src/shared/profiles.ts')
  const { artistInfo } = await dev.ssrLoadModule('/src/services/catalogue/artistInfo.ts')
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
        const search = source === 'QS'
        output.route = search ? 'artist' : 'singers'
        const { items } = await get(output.route, search ? '周杰伦' : '')
        output.entries = items.length
        const card = items.find((t) => t.source === source && t.kind === 'artist')
        if (!card) throw Error('schema')
        const id = card.id
        try {
          const d = await artistInfo(source, id, time())
          output.details = {
            sameId: d.item.id === id,
            titleMatch: d.item.name === card.name,
            art: !!d.item.image,
            description: !!d.description,
            partial: !!d.partial,
            tracks: d.tracks,
            albums: d.albums,
            videos: d.videos,
            dramas: d.dramas
          }
        } catch (e) {
          output.details = reason(e)
        }
        for (const kind of profileTabs(source, 'artistId')) {
          if (kind !== 'artistAlbumsId' && kind !== 'artistVideosId') continue
          const subset = (output[kind] = {})
          const rows = (r) => (kind === 'artistAlbumsId' ? r.items : r.songs)
          try {
            const first = await get(kind, id)
            const a = rows(first)
            subset.total = first.total
            subset.first = a.length
            if (first.more ?? a.length >= 30) {
              const b = rows(await get(kind, id, 2))
              subset.second = b.length
              subset.repeatsFirstPage =
                a.length > 0 && a.length === b.length && a.every((t, i) => t.id === b[i].id)
            }
          } catch (e) {
            subset.error = reason(e)
          }
        }
        const first = await get('artistId', id)
        const list = (r) => (source === 'ME' ? r.items : r.songs)
        output.total = first.total
        output.more = first.more
        output.first = list(first).length
        if (first.more === true) {
          try {
            const a = list(first),
              b = list(await get('artistId', id, 2))
            output.second = b.length
            output.repeatsFirstPage =
              a.length > 0 && a.length === b.length && a.every((x, i) => x.id === b[i].id)
          } catch (e) {
            output.second = reason(e)
          }
        }
        if (['NC', 'QQ', 'KG'].includes(source)) {
          try {
            const r = await get('related', 'artist.' + id)
            output.similar = r.items.length
            if (r.items[0]) output.relatedSongs = (await get('artistId', r.items[0].id)).songs.length
          } catch (e) {
            output.relatedError = reason(e)
          }
        }
        const samples =
          source === 'ME' && first.items.length
            ? (await get('radioId', first.items[0].id)).songs
            : first.songs
        await sampleTracks({
          playbackRestricted,
          qiVideo,
          items: samples,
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
      '.scratch/runs/reports/artist-check.json',
      JSON.stringify(
        {
          checked: new Date().toISOString(),
          version: JSON.parse(readFileSync('package.json', 'utf8')).version,
          sample:
            'First recommended artist or first 周杰伦 result (QS). ME continues through the first drama. Compare details and page boundaries, read the first bytes only of up to 3 eligible entries (6 for QS). No full media download.',
          results: Object.fromEntries(all.map((k) => [k, results[k]]))
        },
        null,
        2
      ) + '\n'
    )
} finally {
  await dev.close()
}

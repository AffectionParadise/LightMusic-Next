import '../helpers/test-output.mjs'
import { createServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { sampleTracks } from '../helpers/stream-sample.mjs'

const sites = ['NC', 'QQ', 'MG', 'ME', 'XM']
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const time = () => AbortSignal.timeout(10500)
const reason = (e) =>
  e.cause?.code ||
  e.detail ||
  (/^(schema( (id|page|-?\d+))?|restricted|HTTP \d+)$/.test(e.message) ? e.message : e.name)
const results = {}
try {
  const { discover } = await dev.ssrLoadModule('/src/services/catalogue/discover.ts')
  const { radioInfo } = await dev.ssrLoadModule('/src/services/catalogue/radioInfo.ts')
  const { playbackRestricted } = await dev.ssrLoadModule('/src/shared/access.ts')
  const online = await dev.ssrLoadModule('/src/services/online.ts')
  for (const source of sites) {
    const route = source === 'QQ' ? 'newRadio' : 'hotRadio'
    const output = (results[source] = { route })
    const get = (kind, term = '', page = 1) => discover(kind, term, page, time(), source)
    try {
      const radio = (await get(route)).items
      output.stations = radio.length
      const station = radio[0]
      if (!station) continue
      try {
        const r = await radioInfo(source, station.id, time())
        output.info = {
          id: r.item.id === station.id,
          title: r.item.name === station.name,
          cover: !!r.item.image,
          description: !!r.description,
          count: r.tracks,
          tags: r.tags.length
        }
      } catch (e) {
        output.info = reason(e)
      }
      if (source === 'ME') {
        try {
          output.related = (await get('related', 'radio.' + station.id)).items.length
        } catch (e) {
          output.related = reason(e)
        }
      }
      const r = await get('radioId', station.id)
      output.total = r.total
      output.more = r.more
      if (r.more) {
        try {
          const b = await get('radioId', station.id, 2)
          output.second = b.songs.length
          output.repeats =
            r.songs.length === b.songs.length && r.songs.every((t, i) => t.id === b.songs[i].id)
        } catch (e) {
          output.second = reason(e)
        }
      }
      await sampleTracks({ items: r.songs, source, time, reason, output, online, playbackRestricted })
    } catch (e) {
      output.error = reason(e)
    }
    console.log(
      source,
      output.stations,
      output.info?.id,
      output.count,
      output.second,
      output.play?.bytes || output.play,
      output.download?.bytes || output.download,
      output.error
    )
  }
  writeFileSync(
    '.scratch/runs/reports/radio-check.json',
    JSON.stringify(
      {
        checked: new Date().toISOString(),
        version: JSON.parse(readFileSync('package.json', 'utf8')).version,
        javaResolvers: false,
        sample:
          'First station in each directory. Profiles and episode lists are checked separately. Up to three eligible candidates, opening bytes only.',
        results
      },
      null,
      2
    ) + '\n'
  )
} finally {
  await dev.close()
}

import '../helpers/test-output.mjs'
import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const { discover } = await dev.ssrLoadModule('/src/services/catalogue/discover.ts')
  const { relatedTerm } = await dev.ssrLoadModule('/src/shared/related.ts')
  const queue = [
    'NC:new',
    'NC:recommended',
    'NC:mvTop',
    'NC:singers',
    'QQ:singers',
    'QQ:new',
    'QQ:mvTop',
    'GG:new',
    'GG:hotSongs',
    'HF:new',
    'HF:hotSongs',
    'ME:program',
    'ME:hotRadio',
    'BI:mvTop',
    'HK:mvTop',
    'DB:newAlbum',
    'DB:hotRadio'
  ]
  const report = Object.fromEntries(queue.map((k) => [k, {}]))
  async function run() {
    while (queue.length) {
      const key = queue.shift(),
        [source, kind] = key.split(':'),
        row = report[key]
      const time = () => AbortSignal.timeout(8500)
      try {
        const list = await discover(kind, '', 1, time(), source)
        const item = list.songs[0] || list.items[0]
        const term = relatedTerm(item.remote ? { ...item, resourceId: item.remote.id } : item)
        const res = await discover('related', term, 1, time(), source)
        row.items = res.items.length
        row.songs = res.songs.length
      } catch (e) {
        row.error =
          e.cause?.code || (/^(HTTP \d+|schema|restricted|id)$/.test(e.message) ? e.message : e.name)
      }
      console.log(key, JSON.stringify(row))
    }
  }
  await Promise.all([run(), run(), run()])
  writeFileSync(
    '.scratch/runs/reports/related-check.json',
    JSON.stringify({ checked: new Date().toISOString(), results: report }, null, 2) + '\n'
  )
} finally {
  await dev.close()
}

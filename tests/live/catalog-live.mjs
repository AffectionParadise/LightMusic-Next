import '../helpers/test-output.mjs'
import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const { directory, supports } = await dev.ssrLoadModule('/src/shared/catalogue.ts')
  const { isRecommendation } = await dev.ssrLoadModule('/src/shared/recommendations.ts')
  const { discover } = await dev.ssrLoadModule('/src/services/catalogue/discover.ts')
  const keys = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(directory)
  const report = Object.fromEntries(keys.map((k) => [k, {}]))
  const error = (e) =>
    e?.cause?.code || (/^HTTP \d+$|^restricted$|^schema( -?\d+)?$/.test(e.message) ? e.message : e.name)
  async function worker() {
    while (keys.length) {
      const key = keys.shift(),
        output = report[key]
      const query = (kind, term) => discover(kind, term, 1, AbortSignal.timeout(8000), key)
      for (const kind of directory[key]) {
        if (kind.endsWith('Id') || ['comments', 'byTag', 'related'].includes(kind)) continue
        const term =
          kind === 'artist' ? '周杰伦' : kind === 'user' ? '音乐' : key === 'LZ' ? '现场' : '夜曲'
        try {
          const { items, songs, notes } = await query(
            kind,
            isRecommendation(kind) || ['rank', 'trends', 'tags', 'allPlaylists'].includes(kind) ? '' : term
          )
          const count = items.length + songs.length + (notes?.length || 0)
          output[kind] = count
          if (items.length) {
            const detail = items[0].kind + 'Id'
            if (supports(key, detail) && !Object.hasOwn(output, detail)) {
              try {
                const r = await query(detail, items[0].id)
                output[detail] = r.songs.length + r.items.length + (r.photos?.length || 0)
              } catch (e) {
                output[detail] = error(e)
              }
            }
          }
        } catch (e) {
          output[kind] = error(e)
        }
      }
      console.log(
        key,
        Object.entries(output)
          .map(([k, v]) => k + '=' + v)
          .join(' ')
      )
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  if (process.argv.length === 2)
    writeFileSync(
      '.scratch/runs/reports/catalog-check.json',
      JSON.stringify({ checked: new Date().toISOString(), results: report }, null, 2) + '\n'
    )
} finally {
  await dev.close()
}

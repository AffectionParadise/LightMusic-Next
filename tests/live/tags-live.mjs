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
  const { sourcesFor } = await dev.ssrLoadModule('/src/shared/catalogue.ts')
  const results = {}
  const reason = (e) =>
    e?.cause?.code || (/^(HTTP \d+|schema( -?\d+)?|id|restricted)$/.test(e.message) ? e.message : e.name)
  for (const key of sourcesFor('tags')) {
    const row = (results[key] = {})
    const query = (kind, term = '', page = 1) => discover(kind, term, page, AbortSignal.timeout(9000), key)
    try {
      const { notes } = await query('tags')
      row.tags = notes.length
      const label = notes.find((n) => n === '流行') || notes[0]
      const p1 = (await query('byTag', label)).items
      row.playlists = p1.length
      if (!p1.length) continue
      const p2 = (await query('byTag', label, 2)).items
      row.page2 = p2.length
      row.fresh = p2.filter((t) => !p1.some((i) => i.id === t.id)).length
      row.songs = (await query('playlistId', p1[0].id)).songs.length
    } catch (e) {
      row.error = reason(e)
    }
    console.log(key, row)
  }
  writeFileSync(
    '.scratch/runs/reports/tags-check.json',
    JSON.stringify({ checked: new Date().toISOString(), results }, null, 2) + '\n'
  )
} finally {
  await dev.close()
}

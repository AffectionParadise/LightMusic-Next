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
  const { profileTabs } = await dev.ssrLoadModule('/src/shared/profiles.ts')
  const tasks = [
    'NC:artist',
    'KG:artist',
    'QQ:artist',
    'KW:artist',
    'MG:artist',
    'QS:artist',
    'QS:playlistArtist',
    'NC:radio',
    'ME:radio',
    'BI:audioAuthor',
    'BI:user',
    'HK:user',
    'FS:user',
    'QI:artist',
    'DB:radio',
    'DB:artist',
    'NC:user',
    'ME:user',
    'QQ:user',
    'DT:user',
    'DB:user',
    'XM:user'
  ]
  const results = Object.fromEntries(tasks.map((task) => [task, {}]))
  const reason = (e) =>
    e.cause?.code || (/^(HTTP \d+|schema( \d+)?|restricted|source)$/.test(e.message) ? e.message : e.name)
  async function worker() {
    while (tasks.length) {
      const key = tasks.shift(),
        [source, target] = key.split(':'),
        report = results[key]
      const query = (kind, id) => discover(kind, id, 1, AbortSignal.timeout(8500), source)
      try {
        let tile
        if (target === 'radio') tile = (await query('hotRadio', '')).items[0]
        else if (target === 'audioAuthor') {
          const item = (await query('hot', '')).items[0]
          tile = item
            ? (await query('playlistId', item.id)).songs
                .flatMap((t) => t.remote?.credits || [])
                .find((t) => t.id)
            : undefined
        } else if (target === 'artist' && source === 'DB') tile = (await query('artist', '周星驰')).items[0]
        else if (target === 'playlistArtist') {
          const p = (await query('recommended', '')).items[0]
          const tracks = p ? (await query('playlistId', p.id)).songs : []
          tile = tracks.flatMap((t) => t.remote?.credits || []).find((c) => c.id)
        } else
          tile = (
            source === 'QS'
              ? await query('artist', '周杰伦')
              : await query(target === 'artist' ? 'singers' : 'user', '音乐')
          ).items[0]
        if (!tile) {
          report.error = 'empty'
          continue
        }
        for (const kind of profileTabs(
          source,
          target === 'audioAuthor' ? 'userId' : target === 'playlistArtist' ? 'artistId' : target + 'Id'
        )) {
          try {
            const d = await query(kind, tile.id)
            report[kind] = d.items.length + d.songs.length + (d.photos?.length || 0)
          } catch (e) {
            report[kind] = reason(e)
          }
        }
      } catch (e) {
        report.error = reason(e)
      }
      console.log(key, report)
    }
  }
  await Promise.all([worker(), worker(), worker()])
  writeFileSync(
    '.scratch/runs/reports/profile-check.json',
    JSON.stringify({ checked: new Date().toISOString(), results }, null, 2) + '\n'
  )
} finally {
  await dev.close()
}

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
  const { commentTerm, canSortComments, commentKind } = await dev.ssrLoadModule('/src/shared/comments.ts')
  const { search } = await dev.ssrLoadModule('/src/services/online.ts')
  const queue = [
    'NC:new',
    'NC:rank',
    'NC:mvTop',
    'KG:new',
    'QQ:new',
    'KW:new',
    'MG:new',
    'ME:program',
    'XM:hotRadio',
    'BI:mvTop',
    'HK:mvTop',
    'QS:search',
    'HF:new',
    'GG:new',
    'FS:new',
    'DB:hotRadio'
  ]
  const report = Object.fromEntries(queue.map((k) => [k, {}]))
  const reason = (e) =>
    e.cause?.code || (/^(HTTP \d+|schema|restricted|id)$/.test(e.message) ? e.message : e.name)
  async function run() {
    while (queue.length) {
      const key = queue.shift(),
        [source, kind] = key.split(':'),
        row = report[key]
      const time = () => AbortSignal.timeout(6500)
      try {
        const list =
          kind === 'search'
            ? { songs: await search('夜曲', source, 1, time()) }
            : await discover(kind, '', 1, time(), source)
        const item = list.songs[0] || list.items[0]
        const r = item.remote
        const t = r
          ? {
              ...item,
              resourceId: r.id,
              commentId: source === 'KG' ? r.id + '~' + r.hash : source === 'QQ' ? r.songId : undefined
            }
          : item
        for (const hot of canSortComments(source, commentKind(t)) ? [false, true] : [false]) {
          const op = hot ? 'hot' : 'latest'
          try {
            const res = await discover('comments', commentTerm(t, hot), 1, time(), source)
            row[op] = res.notes.length
          } catch (e) {
            row[op] = reason(e)
          }
        }
      } catch (e) {
        row.error = reason(e)
      }
      console.log(key, JSON.stringify(row))
    }
  }
  await Promise.all([run(), run(), run()])
  writeFileSync(
    '.scratch/runs/reports/comments-check.json',
    JSON.stringify({ checked: new Date().toISOString(), results: report }, null, 2) + '\n'
  )
} finally {
  await dev.close()
}

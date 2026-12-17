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
  const { commentTerm } = await dev.ssrLoadModule('/src/shared/comments.ts')
  const time = () => AbortSignal.timeout(9000)
  const results = {}
  for (const key of [
    'NC:new',
    'NC:hotRadio',
    'NC:program',
    'NC:rank',
    'KG:new',
    'KW:new',
    'QQ:new',
    'BI:mvTop'
  ]) {
    const [source, kind] = key.split(':')
    const report = (results[key] = {})
    const reason = (e) =>
      e.cause?.code || (/^(HTTP \d+|schema|restricted|id)$/.test(e.message) ? e.message : e.name)
    try {
      const list = await discover(kind, '', 1, time(), source)
      const t = list.songs[0] || list.items[0]
      if (!t) throw Error('schema')
      const r = t.remote
      const target = r
        ? {
            ...t,
            resourceId: r.id,
            programId: r.programId,
            commentId: source === 'KG' ? r.id + '~' + r.hash : source === 'QQ' ? r.songId : undefined
          }
        : t
      for (const hot of [false, true]) {
        const row = (report[hot ? 'hot' : 'latest'] = {})
        try {
          let term = commentTerm(target, hot)
          const first = await discover('comments', term, 1, time(), source)
          row.first = first.threads.length
          row.quotes = first.threads.filter((t) => t.replies.length).length
          row.dated = first.threads.filter((t) => t.timestamp).length
          if (first.more) {
            if (first.cursor) term += '.' + first.cursor
            const second = await discover('comments', term, 2, time(), source)
            row.second = second.threads.length
            row.fresh = second.threads.filter(
              (t) => !first.threads.some((p) => t.author === p.author && t.text === p.text)
            ).length
          }
        } catch (e) {
          row.error = reason(e)
        }
      }
    } catch (e) {
      report.error = reason(e)
    }
    console.log(key, JSON.stringify(report))
  }
  writeFileSync(
    '.scratch/runs/reports/threads-check.json',
    JSON.stringify({ checked: new Date().toISOString(), results }, null, 2) + '\n'
  )
} finally {
  await dev.close()
}

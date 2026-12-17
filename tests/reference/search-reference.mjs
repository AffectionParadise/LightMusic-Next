import { javaRoot } from '../../scripts/java-root.mjs'
// Run after compiling LightMusic-Java with JDK 25. Only record counts and overlap.
import { setTimeout as delay } from 'node:timers/promises'
import { execFile } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { promisify } from 'node:util'
import { createServer } from 'vite'

const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java'
const root = javaRoot()
const classpath = ['classes', 'runtime-lib/*'].map((path) => join(root, 'target', path)).join(delimiter)
const term = '周杰伦'
const run = async (page) => {
  const { stdout } = await promisify(execFile)(
    java,
    [
      '-Djava.awt.headless=true',
      '-Dfile.encoding=UTF-8',
      '-cp',
      classpath,
      'tests/reference/SearchReference.java',
      term,
      String(page)
    ],
    { windowsHide: true, timeout: 110000 }
  )
  const parsed = stdout
    .split(/\r?\n/)
    .filter((s) => s.startsWith('REFERENCE '))
    .map((s) => JSON.parse(s.slice(10)))
  if (parsed.length !== (page === 1 ? 18 : 4)) throw Error('Incomplete Java sample')
  return parsed
}
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const results = []
try {
  const { discover } = await dev.ssrLoadModule('/src/services/catalogue/discover.ts')
  const { search } = await dev.ssrLoadModule('/src/services/online.ts')
  const sample = async (route, page) => {
    const [s, k] = route.split('.')
    const signal = AbortSignal.timeout(12000)
    try {
      const r =
        k === 'music'
          ? { songs: await search(term, s, page, signal) }
          : await discover(k, term, page, signal, s)
      const ids = r.items?.length
        ? r.items.map((t) => (s === 'FS' && k === 'playlist' ? t.id.split('_').at(-1) : t.id))
        : r.songs.map((t) => String(t.remote?.id))
      return { ids, count: ids.length, suggestion: r.items?.some((t) => t.suggestion) || undefined }
    } catch (e) {
      return { error: e.cause?.code || e.message.slice(0, 48) }
    }
  }
  for (const page of [1, 2]) {
    // Six identical-host requests per batch (three from each app).
    // Keep the second comparison outside the first burst.
    if (page > 1) await delay(65000)
    const reference = await run(page)
    await delay(2500)
    const jobs = reference.filter(
      (t) => t.route.split('.').length === 2 && (page === 1 || /^(FS|BI)\./.test(t.route))
    )
    for (const { route, ids, count, error } of jobs) {
      if (route.startsWith('FS.')) await delay(1200)
      const app = await sample(route, page)
      const row = {
        page,
        route,
        java: count ?? error,
        electron: app.count ?? app.error,
        suggestion: app.suggestion
      }
      if (ids && app.ids) {
        row.sameRank = ids.filter((id, i) => id === app.ids[i]).length
        row.overlap = ids.filter((id) => app.ids.includes(id)).length
        if (route.startsWith('FS.') && (row.sameRank !== ids.length || app.count !== ids.length))
          process.exitCode = 1
      }
      if (
        route.startsWith('FS.') &&
        (!ids || !app.ids || (!ids.length && (page === 1 || route !== 'FS.user')))
      )
        process.exitCode = 1
      if (route === 'DB.radio')
        row.otherJavaResults = reference
          .filter((r) => r.route.startsWith('DB.radio.'))
          .map((r) => r.count ?? r.error)
      results.push(row)
      console.log(
        page,
        route,
        row.java,
        row.electron,
        row.sameRank ?? '-',
        row.overlap ?? '-',
        row.suggestion ? 'suggestion' : ''
      )
    }
  }
  mkdirSync('.scratch/runs', { recursive: true })
  writeFileSync('.scratch/runs/search-reference.json', JSON.stringify(results, null, 2))
} finally {
  await dev.close()
}

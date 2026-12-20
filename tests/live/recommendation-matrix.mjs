// Opt-in public network audit. No audio requests or account data.
// A full run visits thousands of tags. LIGHTMUSIC_SITES=XM,KG limits the scope.
import { createServer } from 'vite'
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { join } from 'node:path'
const dir = process.env.LIGHTMUSIC_REPORT || '.scratch/runs/reports/discover'
mkdirSync(dir, { recursive: true })
const file = join(dir, 'matrix.jsonl')
const read = (f) =>
  existsSync(f)
    ? readFileSync(f, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((a) => JSON.parse(a))
    : []
const history = read(file)
const key = ({ s, k, t }) => JSON.stringify([s, k, t])
const didExpand = (x) =>
  x.k === 'tags' ||
  (x.k === 'xmCategory' && !x.t.includes('_')) ||
  x.k === 'xmHome' ||
  (x.k === 'xmLatest' && !x.t) ||
  (x.k === 'xmAnchors' && !x.t) ||
  (x.k === 'xmFm' && !x.t) ||
  (x.k === 'kgBooksId' && x.t === '906') ||
  (x.k === 'kgSheetsId' && x.t.endsWith('_0'))
const done = new Set(history.filter((x) => !didExpand(x)).map(key))
const wanted = process.env.LIGHTMUSIC_CASES ? new Set(read(process.env.LIGHTMUSIC_CASES).map(key)) : null
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const get = (p) => server.ssrLoadModule('/src/' + p + '.ts')
  const { discover } = await get('services/catalogue/discover')
  const { sourcesFor } = await get('shared/catalogue')
  const { recommendations } = await get('core/libraryPage')
  const { tagOptions, loaders } = await get('services/catalogue/recommendationTags')
  const tables = new Map()
  const add = (s, k, t = '') => {
    if (!tables.has(s)) tables.set(s, new Map())
    tables.get(s).set(key({ s, k, t }), { s, k, t })
  }
  for (const k of recommendations) for (const s of sourcesFor(k)) add(s, k)
  for (const k of ['xmCategory', 'xmHome', 'xmFm', 'xmAnchors', 'xmLatest']) add('XM', k)
  add('KG', 'kgBooksId', '906')
  add('KG', 'kgSheetsId', 'rank_1_0')
  for (const val of ['week', 'daily']) add('KG', 'kgBooksId', val)
  for (const val of ['pick_2_0', 'pick_3_0', 'pick_4_0', 'rec_1_0', 'rank_2_0', 'rank_3_0', 'rank_4_0'])
    add('KG', 'kgSheetsId', val)
  const targets = (process.env.LIGHTMUSIC_SITES || '').split(',').filter(Boolean)
  const sites = [...tables.keys()].filter((s) => !targets.length || targets.includes(s))
  const queue = sites.slice()
  const pause = new Map()
  let active = 0
  async function check(q) {
    const { s, k, t } = q
    if (done.has(key(q)) || (wanted && !wanted.has(key(q)))) return
    done.add(key(q))
    const start = Date.now()
    const row = { ...q }
    try {
      const result = await discover(k, t, 1, AbortSignal.timeout(16000), s)
      const ids = [...result.items, ...result.songs]
      row.n =
        ids.length +
        (result.notes?.length || 0) +
        (result.xm?.subjects?.length || 0) +
        (result.xm?.tags?.length || 0) +
        (result.kg?.collections?.length || 0)
      row.more = result.more
      if (ids.some((x) => !x.id || !x.source || (!x.title && !x.name))) row.error = 'identity'
      if (ids.some((x) => x.source !== s)) row.foreign = [...new Set(ids.map((x) => x.source))]
      if (result.failed?.length) row.failed = result.failed
      if (result.xm?.groups)
        for (const group of result.xm.groups) {
          if (k === 'xmFm' && t) continue
          if (k === 'xmCategory' && t.includes('_')) continue
          if (k === 'xmHome' && group.label === '子频道') throw Error('obsolete')
          for (const o of group.options) if (o.term) add(s, k, o.term)
        }
      if (k === 'xmCategory' && t.includes('_') && !result.xm.groups.some((g) => g.selected === t))
        row.error = 'selection'
      if (k === 'kgBooksId' && t === '906')
        for (const g of [...(result.kg?.tags || []), ...(result.kg?.bookRanks || [])]) add(s, k, g.id)
      if (k === 'kgSheetsId' && t.startsWith('rank_') && t.endsWith('_0'))
        for (const tag of result.kg?.tags || []) add(s, k, t.slice(0, -1) + tag.id)
      if (k === 'tags') {
        row.tags = result.notes || []
        for (const t of row.tags) add(s, 'byTag', t)
      }
      if (!t && loaders[k] && result.categories?.length)
        for (const name of result.categories) if (!name.startsWith('分类 - ')) add(s, k, name)
    } catch (e) {
      row.error =
        e.cause?.code || (/^([a-zA-Z -]+[0-9-]*)$/.test(e.message) ? e.message.slice(0, 55) : e.name)
      if (/429|rate limit/i.test(row.error)) pause.set(s, Date.now() + 60000)
    }
    row.ms = Date.now() - start
    appendFileSync(file, JSON.stringify(row) + '\n')
    if (!t || done.size % 100 === 0)
      console.log(done.size, s, k, t ? 'tag' : 'root', row.error || row.n, row.ms)
  }
  async function worker(s, num) {
    const tasks = tables.get(s)
    for (const x of history)
      if (x.s === s && x.k === 'tags') for (const tag of x.tags || []) add(s, 'byTag', tag)
    for (const q of [...tasks.values()]) {
      if (q.t || !loaders[q.k]) continue
      const feed = await tagOptions(q.k, s)
      for (const t of feed.tags) add(s, q.k, t)
      appendFileSync(
        join(dir, 'feeds.jsonl'),
        JSON.stringify({ ...q, count: feed.tags.length, failed: feed.failed }) + '\n'
      )
    }
    if (wanted)
      for (const str of wanted) {
        const [site, k, t] = JSON.parse(str)
        if (s === site) add(s, k, t)
      }
    console.log('start', s, tasks.size)
    const it = tasks.values()
    let at = 0
    await Promise.all(
      Array.from({ length: num }, async () => {
        for (const q of it) {
          if (done.has(key(q)) || (wanted && !wanted.has(key(q)))) continue
          const slot = Math.max(at, Date.now())
          at = slot + (s === 'NC' || s === 'BI' ? 550 : 250)
          await delay(slot - Date.now())
          if (Date.now() < pause.get(s)) await delay(pause.get(s) - Date.now())
          while (active >= 13) await delay(90)
          active++
          try {
            await check(q)
          } finally {
            active--
          }
        }
      })
    )
    console.log('end', s, tasks.size)
  }
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (queue.length) {
        const s = queue.shift()
        await worker(s, s === 'NC' || s === 'BI' ? 1 : 2)
      }
    })
  )
  const byKey = new Map(read(file).map((row) => [key(row), row]))
  const results = [...byKey.values()]
  console.log(
    'complete',
    results.length,
    'empty',
    results.filter((x) => !x.error && !x.n).length,
    'errors',
    results.filter((x) => x.error || x.foreign || x.failed).length
  )
  if (!results.length || results.some((x) => x.error || x.foreign || x.failed)) process.exitCode = 1
} finally {
  await server.close()
}

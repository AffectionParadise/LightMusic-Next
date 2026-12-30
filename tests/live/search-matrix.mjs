// 按需验证真实来源。仅持久化汇总诊断，禁止保存用户详情和媒体网址。
import { createServer } from 'vite'
import { mkdirSync, writeFileSync } from 'node:fs'
const dev = await createServer({
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true, watch: null, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const mod = (f) => dev.ssrLoadModule('/src/' + f + '.ts')
  const { lookup } = await mod('services/search/lookup')
  const { discover } = await mod('services/catalogue/discover')
  const { serviceError } = await mod('services/online')
  const { sourcesFor, supports } = await mod('shared/catalogue')
  const { songChannels, installedSources } = await mod('shared/sources')
  const { searchKinds, repeatedSites } = await mod('shared/lookup')
  const { hitKey } = await mod('core/searchOrder')
  const { publicInfo } = await mod('main/library/publicTrack')
  const { creditLinks } = await mod('shared/trackCredits')
  const time = () => AbortSignal.timeout(12500)
  const kinds = [...searchKinds, 'suggest', 'trends']
  const sources = (kind) =>
    kind === 'music'
      ? [...songChannels, ...['FA', 'LZ'].filter((k) => installedSources.includes(k))]
      : sourcesFor(kind)
  const tasks = kinds
    .flatMap((kind) => sources(kind).map((source) => ({ kind, source })))
    .filter(({ source }) => !process.argv[2] || process.argv.slice(2).includes(source))
  const report = { date: new Date().toISOString(), checks: tasks }
  const dir = '.scratch/runs/reports'
  mkdirSync(dir, { recursive: true })
  const publish = {
    item: (t) => ({ ...t }),
    songs: (rows) => rows.map(publicInfo)
  }
  const { userInfo } = await mod('services/catalogue/userInfo')
  const content = (r) => [...(r.items || []), ...(r.songs || []), ...(r.notes || []), ...(r.photos || [])]
  async function destination(source, kind, term) {
    if (!supports(source, kind)) return 'external'
    const result = await discover(kind, term, 1, time(), source)
    return content(result).length || result.album ? 'ok' : 'empty'
  }
  async function twice(fn) {
    const run = () => fn().catch((e) => e.issue || serviceError(e) || 'error')
    const first = await run()
    return ['external', 'ok', 'end', 'repeated', 'empty'].includes(first) || typeof first === 'number'
      ? first
      : run()
  }
  async function check(task) {
    const { kind, source } = task
    const term =
      kind === 'trends'
        ? ''
        : kind === 'lyricSearch'
          ? '故事的小黄花'
          : source === 'ME'
            ? '山新'
            : source === 'LZ'
              ? '吉隆坡'
              : '周杰伦'
    task.term = term
    if (!searchKinds.includes(kind)) {
      task.rows = await twice(async () => content(await discover(kind, term, 1, time(), source)).length)
      return
    }
    const page = async (n) => {
      const r = await lookup({ kind, term, source, page: n }, time(), publish, () => {})
      if (r.failed.length) throw Object.assign(Error('provider'), { issue: r.issues[source] })
      return r
    }
    let data
    task.rows = await twice(async () => {
      data = await page(1)
      return data.items.length + data.songs.length
    })
    if (!data || !task.rows) return
    const rows = [...data.songs, ...data.items]
    task.invalid = rows.filter(
      (t) => !t.id || t.id === '0' || !(t.title || t.name)?.trim() || !t.source
    ).length
    if (rows.some((t) => t.suggestion || t.catalogueMatch))
      task.scope = rows.some((t) => t.suggestion) ? 'suggestion' : 'catalogue'
    if (data.songs.length) task.album = data.songs.filter((t) => t.album && t.album !== 'MV').length
    const item = data.items[0]
    const song = data.songs[0]
    if (kind === 'user' && item)
      task.profile = await twice(async () => {
        const info = await userInfo(source, item.id, time(), item)
        return info.item.id === item.id && info.item.name ? 'ok' : 'empty'
      })
    if (item) task.detail = await twice(() => destination(item.source, item.kind + 'Id', item.id))
    if (song && !song.suggestion && !song.catalogueMatch) {
      // 节目搜索也会返回按歌手、专辑导航的曲目，不能把所有专辑编号都当成电台编号。
      const { artists, album } = creditLinks(song)
      for (const link of [artists[0], album]) {
        if (!link?.name || ['—', '-'].includes(link.name)) continue
        const { source: site, kind: target, term: value } = link.target
        if (target === 'userId')
          task.profile = await twice(async () => {
            const info = await userInfo(site, value, time())
            return info.item.id === value && info.item.name ? 'ok' : 'empty'
          })
        task[target + 'Link'] = await twice(() => destination(site, target, value))
      }
    }
    task.page2 = !data.more
      ? 'end'
      : await twice(async () => {
          const next = await page(2)
          if (!next.songs.length && !next.items.length) return 'end'
          if (repeatedSites(rows, { ...next, ended: [] }).includes(source)) return 'repeated'
          const seen = new Set(rows.map(hitKey))
          return [...next.items, ...next.songs].filter((t) => !seen.has(hitKey(t))).length
        })
  }
  let cursor = 0
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (cursor < tasks.length) {
        const task = tasks[cursor++]
        await check(task)
        writeFileSync(
          dir + (process.argv[2] ? '/search-retest.json' : '/search-matrix.json'),
          JSON.stringify(report, null, 2) + '\n'
        )
      }
    })
  )
  console.log('Entries', tasks.length, 'with results', tasks.filter((x) => x.rows > 0).length)
  console.table(
    tasks.filter(
      (x) =>
        !x.rows ||
        typeof x.rows !== 'number' ||
        x.invalid ||
        Object.entries(x).some(
          ([k, v]) =>
            /Link|detail|page2/.test(k) &&
            typeof v === 'string' &&
            !['external', 'ok', 'end', 'repeated'].includes(v)
        )
    )
  )
} finally {
  await dev.close()
}

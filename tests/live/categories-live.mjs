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
  const { discover } = await dev.ssrLoadModule('/src/services/catalogue/discover.ts')
  const { recommendationTags } = await dev.ssrLoadModule('/src/shared/recommendations.ts')
  const jobs = [
    ['MG', 'newAlbum', ''],
    ['FS', 'new', ''],
    ['NC', 'mvTop', '欧美'],
    ['QQ', 'mvTop', '内地'],
    ['HK', 'mvTop', '音乐'],
    ['BI', 'mvTop', '音乐'],
    ['GG', 'hotSongs', '日榜'],
    ['GG', 'hotSongs', '纯音乐'],
    ['GG', 'new', '华语'],
    ['HF', 'hotSongs', '周下载榜'],
    ['FS', 'new', '翻唱 - 网站推荐'],
    ['FS', 'new', '所有伴奏'],
    ['FS', 'hotSongs', '翻唱 - 分享'],
    ['QI', 'singers', '女'],
    ['XM', 'hotRadio', '音乐'],
    ['DT', 'newAlbum', '家居生活 - 客厅'],
    ['DB', 'radioId', '1292052'],
    ['DB', 'radioPostersId', '1292052']
  ]
  const results = {}
  async function worker() {
    while (jobs.length) {
      const [source, kind, tag] = jobs.shift()
      const key = [source, kind, tag].join('/')
      const r = (results[key] = {})
      const run = (k, t, p = 1) => discover(k, t, p, AbortSignal.timeout(10500), source)
      try {
        if (tag && !kind.endsWith('Id') && !recommendationTags(source, kind).includes(tag))
          throw Error('tag')
        const first = await run(kind, tag)
        r.count = first.photos?.length ?? first.songs.length + first.items.length
        if (source === 'MG') {
          r.albums = []
          for (const item of first.items.slice(0, 2)) {
            const tracks = await run('albumId', item.id)
            r.albums.push({
              id: item.id,
              count: tracks.songs.length,
              directory: tracks.songs.some((t) => t.remote?.catalogueMatch),
              unmatched: tracks.songs.filter((t) => String(t.remote?.releaseId) !== item.id).length
            })
          }
        }
        if (source === 'XM') {
          r.dynamic = first.categories?.length || 0
          for (const c of ['新品榜 - 有声书', '音乐 - 流行']) {
            if (!first.categories?.includes(c)) continue
            const next = await run('hotRadio', c)
            r[c] = { count: next.items.length, total: next.total }
          }
        }
        if (source === 'FS' && !tag && first.songs.length) {
          const { search } = await dev.ssrLoadModule('/src/services/online.ts')
          const second = await run('new', '', 2)
          r.second = second.songs.length
          r.overlap = second.songs.filter((t) => first.songs.some((s) => s.id === t.id)).length
          const matches = await search(first.songs[0].title, 'FS', 1, AbortSignal.timeout(11000))
          r.search = matches.some((t) => t.id === first.songs[0].id)
          r.directory = matches.some((t) => t.remote?.catalogueMatch)
        }
        if (source === 'DT' && first.items.length) {
          const seen = new Set()
          r.pages = []
          for (let i = 1; i <= 3; i++) {
            const page = await run('albumId', first.items[0].id, i)
            const urls = page.photos.map((t) => t.src)
            r.pages.push({ count: urls.length, duplicates: urls.filter((t) => seen.has(t)).length })
            for (const u of urls) seen.add(u)
            if (!page.more) break
          }
        }
      } catch (e) {
        r.error =
          e.cause?.code ||
          (/^(tag|restricted|schema( -?\d+)?|HTTP \d+)$/.test(e.message) ? e.message : e.name)
      }
      console.log(key, r)
    }
  }
  await Promise.all([worker(), worker()])
  writeFileSync(
    '.scratch/runs/reports/category-check.json',
    JSON.stringify({ checked: new Date().toISOString(), results }, null, 2) + '\n'
  )
} finally {
  await dev.close()
}

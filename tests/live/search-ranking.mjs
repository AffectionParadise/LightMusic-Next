// Explicit opt-in. Fetch one page per query and replay the same rows locally.
// Never print user profiles, provider payloads, excerpts, or network addresses.
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import { pinyin } from 'pinyin-pro'

const dev = await createServer({
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true, watch: null, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const mod = (f) => dev.ssrLoadModule('/src/' + f + '.ts')
  const { lookup, lookupSources } = await mod('services/search/lookup')
  const { createRanker, hitKey } = await mod('core/searchOrder')
  const { sourceFields } = await mod('core/searchHit')
  const publish = {
    item: (t) => t,
    songs: (rows) =>
      rows.map((t) => ({
        id: t.id,
        source: t.source,
        title: t.title,
        artist: t.artist,
        album: t.album,
        duration: t.duration,
        video: t.video,
        ...sourceFields(t)
      }))
  }
  for (const [kind, term] of [
    ['music', '小熊 金志文'],
    ['music', '晴天 现场'],
    ['music', '小酒窝 林俊杰 蔡卓妍'],
    ['artist', '孙燕姿'],
    ['album', '叶惠美'],
    ['playlist', '轻音乐'],
    ['lyricSearch', '故事的小黄花'],
    ['programSearch', '夜读'],
    ['mv', '晴天 周杰伦'],
    ['radio', '音乐'],
    ['user', '音乐']
  ]) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(kind)) continue
    const request = { kind, term, page: 1, source: 'ALL', originalOrder: true }
    const sites = lookupSources(request)
    const data = await lookup(request, AbortSignal.timeout(12500), publish)
    const rows = data.songs.length ? data.songs : data.items
    const groups = sites.map((s) => rows.filter((t) => t.source === s))
    const rank = (opts) => createRanker(term, true, false, { kind, ...opts })(groups)
    const before = rank({ legacy: true })
    const after = rank({ fuzzy: true, phonetic: (s) => pinyin(s, { toneType: 'none' }) })
    const keys = rows.map(hitKey).sort()
    assert.deepEqual(after.map((e) => e.key).sort(), keys)
    assert.deepEqual(before.map((e) => e.key).sort(), keys)
    assert.equal(new Set(keys).size, keys.length)
    const first = after.find((e) => !e.scope && e.match.grade <= 1)
    const position = first ? before.findIndex((e) => e.key === first.key) + 1 : '-'
    console.log(
      kind,
      term,
      data.responded + '/' + sites.length,
      after.length,
      after[0]?.match.reason || '-',
      position,
      first ? after.indexOf(first) + 1 : '-',
      data.failed.map((site) => site + '=' + data.issues[site]).join(',') || '-'
    )
  }
} finally {
  await dev.close()
}

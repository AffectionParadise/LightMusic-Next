// Anonymous, metadata only. Exercise the same labels and detail requests as the client.
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  envFile: false,
  logLevel: 'silent',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true }
})
const load = (path) => server.ssrLoadModule('/src/' + path + '.ts')
const signal = () => AbortSignal.timeout(15000)
try {
  const { discover } = await load('services/catalogue/discover')
  const { presetTags } = await load('shared/recommendations')
  const { requireSource } = await load('services/sources/registry')
  const { musicInfo } = await load('services/catalogue/kuwo')
  const { miguInfo } = await load('services/catalogue/miguInfo')
  const { trackDetail } = await load('services/sources/qs/search')
  const jobs = []
  for (const source of ['NC', 'MG', 'FS', 'KW', 'DB', 'QS']) {
    for (const kind of ['new', 'hotSongs', 'hotRadio', 'recommended', 'newAlbum', 'mvTop']) {
      if (source === 'QS' && ['new', 'hotSongs'].includes(kind)) jobs.push([source, kind, '', kind])
      for (const [term, row] of Object.entries(presetTags(source, kind))) {
        const code = row.CATALOGUE_FEED
        if (/^(?:fs|kw|mgHome|mgAuditions|ncCategories|dbReleases)/.test(code))
          jobs.push([source, kind, term, code])
      }
    }
  }
  const filter = process.argv.slice(2)
  const selected = jobs.filter(
    ([site, , , code]) => !filter.length || filter.includes(site) || filter.includes(code)
  )
  const checkGuest = !filter.length || filter.includes('XM')
  assert.ok(selected.length || (checkGuest && filter.length === 1))
  let passed = 0
  let count = 0
  for (const [source, kind, term, code] of selected) {
    const pages = []
    const seen = new Set()
    let first
    try {
      for (let page = 1; page <= 12; page++) {
        const result = await discover(kind, term, page, signal(), source)
        const entries = [...result.items, ...result.songs]
        assert.ok(entries.length)
        first ??= entries[0]
        for (const row of entries) {
          const id = row.remote?.id ?? row.id
          assert.ok(id && (row.title || row.name) && row.source === source)
          assert.ok(!seen.has(id))
          seen.add(id)
          if (source === 'FS' && row.remote && !row.video) assert.match(id, /^(yc|fc|bz)_[1-9]\d*$/)
        }
        pages.push(entries.length)
        if (!result.more) {
          if (result.total != null) assert.equal(seen.size, result.total)
          break
        }
        assert.ok(page < 12)
      }
      let detail = 'list'
      if (first.kind && source !== 'DB') {
        const sub = await discover(first.kind + 'Id', first.id, 1, signal(), source)
        assert.ok(sub.songs.length && sub.songs.every((song) => song.source === source))
        detail = 'tracks=' + sub.songs.length
      } else if (source === 'KW' || source === 'MG' || source === 'QS') {
        const id = first.remote.id
        const item = await { KW: musicInfo, MG: miguInfo, QS: trackDetail }[source](id, signal())
        assert.ok(item)
        if (source === 'MG') assert.equal(String(item.copyrightId), id)
        if (source === 'QS') assert.equal(String(item.id), id)
        detail = 'metadata'
      }
      console.log('PASS', source, code, pages.join('+'), detail)
      count += seen.size
      passed++
    } catch (error) {
      console.error(
        'FAIL',
        source,
        code,
        pages.join('+'),
        /^(HTTP \d+|schema( \w+)?|restricted)$/.test(error.message) ? error.message : error.name
      )
      process.exitCode = 1
    }
  }
  console.log('routes', passed, '/', selected.length, 'rows', count)
  if (checkGuest) {
    const client = { signal: signal(), fetch, csrf: async () => '' }
    await assert.rejects(requireSource('XM').account.self(client), /^Error: expired$/)
    console.log('PASS XM guest rejected')
  }
} finally {
  await server.close()
}

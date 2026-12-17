// Opt-in live check with public keywords. No profile, account or playback needed.
import { createServer } from 'vite'
import { mkdirSync, writeFileSync } from 'node:fs'
import JSON5 from 'json5'
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const { songChannels } = await dev.ssrLoadModule('/src/shared/sources.ts')
  const { sourcesFor } = await dev.ssrLoadModule('/src/shared/catalogue.ts')
  const { search } = await dev.ssrLoadModule('/src/services/online.ts')
  const { discover } = await dev.ssrLoadModule('/src/services/catalogue/discover.ts')
  const kinds = [
    'music',
    'artist',
    'album',
    'playlist',
    'lyricSearch',
    'mv',
    'programSearch',
    'user',
    'radio',
    'suggest',
    'trends'
  ]
  const tasks = kinds.flatMap((kind) =>
    (kind === 'music' ? songChannels : sourcesFor(kind)).map((source) => ({ kind, source }))
  )
  tasks.push({ kind: 'music', source: 'FA' }, { kind: 'music', source: 'LZ' })
  const report = { at: new Date().toISOString(), checks: [], kuwo: [] }
  async function check({ kind, source }) {
    const keyword =
      kind === 'trends'
        ? ''
        : kind === 'lyricSearch'
          ? '故事的小黄花'
          : source === 'ME'
            ? '山新'
            : source === 'LZ'
              ? '吉隆坡'
              : '周杰伦'
    const sig = AbortSignal.timeout(12000)
    let error = ''
    try {
      const d =
        kind === 'music'
          ? { songs: await search(keyword, source, 1, sig, (_, e) => (error = e)) }
          : await discover(kind, keyword, 1, sig, source)
      const rows = [...(d.items || []), ...d.songs, ...(d.notes || [])]
      const scope = rows.some((r) => r.suggestion || r.remote?.suggestion)
        ? 'suggestion'
        : rows.some((r) => r.catalogueMatch || r.remote?.catalogueMatch)
          ? 'index'
          : rows.length
            ? 'ok'
            : 'empty'
      return {
        kind,
        source,
        keyword,
        count: rows.length,
        scope,
        ...(d.categories?.length ? { categories: d.categories.length } : {})
      }
    } catch (e) {
      return {
        kind,
        source,
        keyword,
        count: 0,
        scope: 'failed',
        error: error || e.cause?.code || e.message.slice(0, 80)
      }
    }
  }
  let cursor = 0
  async function worker() {
    while (cursor < tasks.length) {
      const i = cursor++
      report.checks[i] = await check(tasks[i])
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  for (const kind of kinds)
    console.log(
      kind,
      report.checks
        .filter((r) => r.kind === kind)
        .map((r) => r.source + ' ' + r.count + (r.scope === 'ok' ? '' : ' (' + (r.error || r.scope) + ')'))
        .join(', ')
    )
  for (const page of [1, 2]) {
    // Independent copy of the Java KwMusicSearchReq parameters. Compare stable recording IDs, not titles.
    const args = new URLSearchParams({
      client: 'kt',
      all: '周杰伦',
      pn: String(page - 1),
      rn: '30',
      uid: '794762570',
      ver: 'kwplayer_ar_9.2.2.1',
      vipver: '1',
      show_copyright_off: '1',
      newver: '1',
      ft: 'music',
      cluster: '0',
      strategy: '2012',
      encoding: 'utf8',
      rformat: 'json',
      vermerge: '1',
      mobi: '1',
      issubtitle: '1'
    })
    const signal = AbortSignal.timeout(12000)
    try {
      const [reference, tracks] = await Promise.all([
        fetch('https://search.kuwo.cn/r.s?' + args, { signal, redirect: 'error' })
          .then((r) => r.text())
          .then(JSON5.parse),
        search('周杰伦', 'KW', page, signal)
      ])
      const expected = reference.abslist.map((t) => String(t.DC_TARGETID))
      const actual = tracks.map((t) => t.remote?.id)
      const matched = expected.filter((id, i) => id === actual[i]).length
      report.kuwo.push({ page, expected, actual, matched })
      console.log('Kuwo', page, expected.length, actual.length, matched)
      if (matched === 0 || matched !== actual.length || matched !== expected.length) process.exitCode = 1
    } catch (e) {
      report.kuwo.push({ page, error: e.message })
      process.exitCode = 1
    }
  }
  mkdirSync('.scratch/runs', { recursive: true })
  writeFileSync('.scratch/runs/search-check.json', JSON.stringify(report, null, 2))
} finally {
  await dev.close()
}

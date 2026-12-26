// Opt-in metadata checks. Never fetch a resolved media URL, use a fallback
// provider, simulate authorization or print signed addresses.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const load = (file) => server.ssrLoadModule('/src/services/' + file + '.ts')
const timeout = () => AbortSignal.timeout(12000)
const failures = []
async function check(label, task) {
  try {
    await task()
  } catch (e) {
    failures.push(label)
    console.log('FAIL', label, e.detail || e.cause?.code || e.name)
  }
}
try {
  const { requireSource } = await load('sources/registry')
  const { search, catalogueIssue } = await load('online')
  const { discover } = await load('catalogue/discover')
  async function denied(source, id, title, duration, reason, purpose = 'download') {
    const api = requireSource(source)
    const request = {
      song: { source, title, duration, remote: { id } },
      id,
      signal: timeout(),
      quality: 128000,
      requested: 128000,
      enhanced: false,
      backups: [],
      purpose
    }
    // Only invoke the provider's own resolver. Stop on any change of grant.
    await assert.rejects((api.link || api.media)(request), { detail: reason })
    console.log(source, id, purpose, reason)
  }
  await check('QS', async () => {
    await denied(
      'QS',
      '6914152346398246914',
      '1 Khz Sinewave With Bottom Half Clipped',
      63.205,
      'preview',
      'play'
    )
    await denied('QS', '7448849953747683344', 'Sine Wave 1000 Hz', 87, 'audio-download')
  })
  await check('FS', async () => {
    await denied('FS', 'bz_2946274', '音效', 0, 'audio-download')
    await denied('FS', 'bz_2213169', '早上的鸟叫 很好有环境音 少量水声【音效】', 0, 'audio-download')
  })
  await check('MG', async () => {
    await denied('MG', '15788200129', '浅滩的白噪音', 90, 'audio-download')
  })

  await check('QI', async () => {
    const { qiDirectory } = await load('catalogue/qiDirectory')
    const id = 'T10065417327'
    const r = await qiDirectory('song/tracklink', { TSID: id, rate: '128' }, timeout())
    assert.equal(r.data.TSID, id)
    console.log(
      'QI',
      id,
      'vip',
      Number(r.data.isVip),
      'paid',
      Number(r.data.isPaid),
      'download',
      r.data.canDownload === true
    )
  })
  for (const [source, term] of [
    ['GG', '白噪音'],
    ['FA', '环境音'],
    ['LZ', '环境音'],
    ['HF', '环境音'],
    ['HK', '猫叫声'],
    ['YY', '动物叫声']
  ]) {
    await check(source, async () => {
      let rows, reason
      try {
        rows =
          source === 'HK' || source === 'YY'
            ? (await discover('mv', term, 1, timeout(), source)).songs
            : await search(term, source, 1, timeout(), (_, issue) => {
                reason = issue
              })
      } catch (e) {
        const issue = reason || catalogueIssue(source, e)
        if (!['hfMaintenance', 'restricted', 'yyDns'].includes(issue)) throw e
        console.log(source, issue)
        return
      }
      assert.ok(rows.every((t) => t.source === source))
      console.log(
        source,
        'listed',
        rows.length,
        'title contains term',
        rows.filter((t) => t.title.includes(term)).length
      )
    })
  }
} finally {
  await server.close()
}
assert.deepEqual(failures, [])

// Public metadata only. Emit counts and timings, never search results or addresses.
import assert from 'node:assert/strict'
import { lookup, resolve4, resolve6 } from 'node:dns/promises'
import { createServer } from 'vite'
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const load = (f) => dev.ssrLoadModule('/src/services/' + f + '.ts')
const real = globalThis.fetch
const failures = []
const hosts = [
  'search-api.yinyuetai.com',
  'video-api.yinyuetai.com',
  'api.qishui.com',
  'api-vehicle.volcengine.com',
  'haokan.baidu.com',
  'www.baidu.com',
  'www.hifiti.net'
]
const stats = []
globalThis.fetch = async (input, init) => {
  const u = new URL(input)
  if (
    !hosts.includes(u.hostname) ||
    u.protocol !== 'https:' ||
    /\.(mp4|mp3|aac|flac|m4a|m3u8|wav)$/i.test(u.pathname)
  )
    throw Error('catalogue only')
  const start = Date.now()
  let status
  try {
    const response = await real(input, { ...init, credentials: 'omit', redirect: 'manual' })
    status = response.status
    return response
  } catch (e) {
    status = e.cause?.code || e.name
    throw e
  } finally {
    stats.push([u.hostname, status, Date.now() - start])
  }
}
const budget = () => AbortSignal.timeout(12000)
async function test(label, task) {
  stats.length = 0
  try {
    await task()
    console.log('PASS', label, JSON.stringify(stats))
  } catch (e) {
    failures.push(label)
    console.log('FAIL', label, e.cause?.code || e.name, JSON.stringify(stats))
  }
}
try {
  const { discover } = await load('catalogue/discover')
  const { search } = await load('sources/qs/search')
  for (const host of hosts.slice(0, 4)) {
    const res = await Promise.all(
      [lookup(host, { all: true }), resolve4(host), resolve6(host)].map((p) =>
        p.then(
          (x) => x.length,
          (e) => e.code
        )
      )
    )
    console.log(host, 'system / A / AAAA', res.join('/'))
  }
  await test('QS', async () => {
    const ids = new Set()
    for (const page of [1, 2]) {
      const s = await search('春天', page, budget())
      console.log('QS page', page, s.length)
      assert.ok(s.length)
      for (const t of s) {
        assert.ok(!ids.has(t.id), 'duplicate track')
        ids.add(t.id)
      }
    }
    assert.ok(
      stats.filter(([h]) => h === 'api-vehicle.volcengine.com').filter(([, status]) => status === 200)
        .length <= 1
    )
  })
  await test('HK direct', async () => {
    const id = '10115130200738771389'
    const direct = await discover('mv', 'https://haokan.baidu.com/v?vid=' + id, 1, budget(), 'HK')
    assert.equal(direct.songs.length, 1)
    assert.equal(String(direct.songs[0].remote?.id), id)
    assert.ok(direct.songs[0].title && direct.songs[0].duration > 0)
    assert.equal(stats.length, 1)
    const alias = await discover(
      'mv',
      'https://hksp.baidu.com/v?vid=' + id + '&from=share',
      1,
      budget(),
      'HK'
    )
    assert.equal(alias.songs.length, 1)
    assert.equal(alias.songs[0].id, direct.songs[0].id)
    assert.equal(alias.songs[0].duration, direct.songs[0].duration)
    assert.equal(alias.songs[0].title, direct.songs[0].title)
    assert.equal(stats.length, 2)
    console.log('HK canonical and hksp link matched', direct.songs[0].duration)
  })
  for (const source of ['HK', 'YY'])
    await test(source, async () => {
      const top = await discover('mvTop', '', 1, budget(), source)
      const first = top.songs[0]
      const hits = await discover('mv', first.title, 1, budget(), source)
      const match = hits.songs.find((t) => t.id === first.id)
      assert.ok(match)
      console.log(
        source,
        'chart',
        top.songs.length,
        'exact hit',
        !!match,
        'directory',
        !!match.remote?.catalogueMatch
      )
    })
  // Verify identical IDs through the production search path, not just status codes.
  for (const source of ['YY', 'HK']) {
    await test(source + ' public catalogue', async () => {
      const batch =
        source === 'YY'
          ? await (await load('sources/yy/videos')).recommendation('yyLive', 1, budget(), 100)
          : await (await load('sources/hk/search')).publicFeed('recommend', budget())
      assert.ok(batch.songs.length)
      const chart = await discover('mvTop', '', 1, budget(), source)
      const first = batch.songs.find((t) => t.title.length >= 3 && !chart.songs.some((s) => s.id === t.id))
      assert.ok(first)
      const hits = await discover('mv', first.title, 1, budget(), source)
      const exact = hits.songs.find((t) => t.id === first.id)
      assert.ok(exact)
      console.log(
        source,
        'public rows',
        batch.songs.length,
        'exact hit',
        !!exact,
        'directory',
        !!exact.remote?.catalogueMatch
      )
    })
  }
  await test('HK topic durations', async () => {
    const { publicFeed } = await load('sources/hk/search')
    const r = await publicFeed('chongwu_new', budget(), 40)
    const timed = r.songs.filter((t) => t.duration > 0 && t.remote.duration === t.duration)
    assert.ok(timed.length)
    const hit = timed[0]
    const d = await discover('mv', 'vid:' + hit.remote.id, 1, budget(), 'HK')
    assert.equal(d.songs[0].id, hit.id)
    assert.ok(Math.abs(d.songs[0].duration - hit.duration) <= 1)
    console.log('HK timed', timed.length, 'of', r.songs.length, 'same ID and duration')
  })
  await test('YY compound terms', async () => {
    const r = await discover('mv', 'KCON 问候', 1, budget(), 'YY')
    assert.ok(r.songs.length > 0)
    assert.ok(r.songs.every((t) => /KCON/i.test(t.title) && t.title.includes('问候')))
    assert.ok(r.songs.some((t) => t.remote?.id === '7099249458671640576'))
    assert.equal(new Set(r.songs.map((t) => t.id)).size, r.songs.length)
    console.log('YY confirmed compound matches', r.songs.length)
  })
  for (const q of ['KCON', '茄子蛋'])
    await test('YY ' + q, async () => {
      const ids = new Set()
      for (let page = 1; page <= 6; page++) {
        const r = await discover('mv', q, page, budget(), 'YY')
        assert.ok(r.songs.length)
        for (const t of r.songs) {
          assert.ok((t.title + ' ' + t.artist).toLowerCase().includes(q.toLowerCase()))
          assert.ok(!ids.has(t.id), 'duplicate video')
          ids.add(t.id)
        }
        console.log(
          'YY',
          q,
          'page',
          page,
          r.songs.length,
          'directory',
          r.songs.filter((t) => t.remote?.catalogueMatch).length
        )
        if (!r.more) break
      }
      if (q === 'KCON') {
        const later = await discover('playlistId', '7098204220213551104', 2, budget(), 'YY')
        const expected = later.songs.filter((t) => /kcon/i.test(t.title))
        assert.ok(expected.length > 0)
        assert.ok(
          expected.every((t) => ids.has(t.id)),
          'missing matches after playlist position 30'
        )
        console.log('YY confirmed from playlist page 2', expected.length)
      }
    })
} finally {
  globalThis.fetch = real
  await dev.close()
}
assert.deepEqual(failures, [])

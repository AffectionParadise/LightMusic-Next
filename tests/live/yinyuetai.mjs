// Only anonymous catalogue, DNS and application-status checks. No media or account access.
import assert from 'node:assert/strict'
import { lookup, Resolver } from 'node:dns/promises'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  envFile: false,
  logLevel: 'silent',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true }
})
const task = () => AbortSignal.timeout(15000)
const host = 'video-api.yinyuetai.com'
// Opt in explicitly. Only the public service names below go to external
// resolvers. Never use the returned addresses for application requests.
async function compareDNS(name) {
  const query = async (server) => {
    const resolver = new Resolver({ timeout: 2500, tries: 1 })
    resolver.setServers([server])
    return resolver.resolve4(name).then(
      () => 'resolved',
      (e) => e.code
    )
  }
  const https = async () => {
    const response = await fetch('https://dns.alidns.com/resolve?name=' + name + '&type=A', {
      signal: task(),
      credentials: 'omit',
      redirect: 'error',
      headers: { accept: 'application/dns-json' }
    })
    if (!response.ok) return 'HTTP ' + response.status
    const result = await response.json()
    const soa = result.Authority?.some((r) => r.type === 6)
    return 'status=' + Number(result.Status) + (soa ? ' SOA' : '')
  }
  const [ali, dnsPod, doh] = await Promise.all([
    query('223.5.5.5'),
    query('119.29.29.29'),
    https().catch((e) => e.cause?.code || e.name)
  ])
  console.log('COMPARE', name, 'AliDNS', ali, 'DNSPod', dnsPod, 'AliDNS HTTPS', doh)
}
const direct = (path) =>
  fetch('https://' + host + '/video/' + path, { signal: task(), redirect: 'error', credentials: 'omit' })
const counts = async (label, job) => {
  try {
    console.log('PASS', label, await job())
  } catch (e) {
    process.exitCode = 1
    console.error(
      'FAIL',
      label,
      e.name,
      e.cause?.code || '',
      e instanceof assert.AssertionError
        ? 'assertion'
        : /^(schema|restricted|id|source|limit|HTTP \d+)$/.test(e.message)
          ? e.message
          : ''
    )
  }
}
const check = (songs) => {
  assert.ok(songs.length)
  for (const song of songs) {
    assert.ok(song.source === 'YY' && song.video && song.title)
    assert.match(song.remote.id, /^[1-9]\d{0,23}$/)
    assert.equal('urls' in song.remote, false)
  }
  return songs.map((s) => s.remote.id)
}
try {
  const { discover } = await server.ssrLoadModule('/src/services/catalogue/discover.ts')
  const { lookup: search } = await server.ssrLoadModule('/src/services/search/lookup.ts')
  const { requireSource } = await server.ssrLoadModule('/src/services/sources/registry.ts')
  const { playlistInput, playlistLink } = await server.ssrLoadModule('/src/shared/playlist.ts')
  const { json } = await server.ssrLoadModule('/src/services/media/remote.ts')
  const adapter = requireSource('YY')
  const browse = (kind, term = '', page = 1) => discover(kind, term, page, task(), 'YY')
  for (const part of [
    'www',
    'share',
    'video-api',
    'account-api',
    'person-api',
    'interaction-api',
    'search-api',
    'member-api',
    'index',
    'so',
    'member',
    'mapi',
    'm',
    'h5'
  ]) {
    try {
      await lookup(part + '.yinyuetai.com')
      console.log('DNS', part, 'resolved')
    } catch (e) {
      console.log('BLOCKED DNS', part, e.code)
    }
    if (process.argv.includes('--compare-dns')) await compareDNS(part + '.yinyuetai.com')
  }
  const result = await search({ source: 'YY', kind: 'mv', term: '音乐', page: 1 }, task(), {
    songs: (rows) => rows,
    item: (r) => r
  })
  console.log(
    result.songs[0]?.remote?.catalogueMatch ? 'CATALOGUE' : result.responded ? 'RECHECK' : 'BLOCKED',
    'keyword search',
    result.issues.YY || result.songs.length
  )
  for (const path of [
    'list?tab=recommends&sinceId=0&size=20',
    'playlist/listByScene?size=12&offset=0',
    'playlist/listByUser',
    'listByUser',
    'explore/channels',
    'explore/channelPlaylists?channelId=6998475633361805312&offset=0&size=12',
    'listByPlaylist?playlistId=7098204220213551104&sinceId=0&size=20'
  ]) {
    const label = path.split('?')[0]
    try {
      const response = await direct(path)
      const code = (await response.json()).code
      console.log(code === 0 ? 'RECHECK' : 'BLOCKED', label, 'HTTP', response.status, 'code', Number(code))
    } catch (e) {
      console.log('BLOCKED', label, e.cause?.code || e.name)
    }
  }
  for (const [kind, term] of [
    ['mv', 'aespa'],
    ['mv', '房东的猫'],
    ['playlist', 'KCON']
  ]) {
    await counts(kind + ' · ' + term, async () => {
      const r = await search({ source: 'YY', kind, term, page: 1 }, task(), {
        songs: (rows) => rows,
        item: (item) => item
      })
      assert.equal(r.responded, 1)
      const hits = kind === 'mv' ? r.songs : r.items
      assert.ok(hits.length > 0)
      assert.equal(new Set(hits.map((hit) => hit.id)).size, hits.length)
      for (const item of hits) {
        assert.equal(item.source, 'YY')
        assert.ok(
          (kind === 'mv' ? item.title + ' ' + item.artist : item.name)
            .toLowerCase()
            .includes(term.toLowerCase())
        )
      }
      return (
        hits.length +
        (hits[0].catalogueMatch || hits[0].remote?.catalogueMatch ? ' catalogue matches' : ' site results')
      )
    })
  }
  for (const term of ['房东的猫', 'aespa', '林俊杰']) {
    await counts('artist pages · ' + term, async () => {
      const ids = []
      for (let page = 1; page <= 27; page++) {
        const r = await browse('mv', term, page)
        ids.push(...check(r.songs))
        if (!r.songs[0].remote.catalogueMatch) return 'site search available, recheck catalogue'
        assert.ok(r.songs.length <= 30)
        for (const s of r.songs) {
          assert.equal(s.remote.catalogueMatch, true)
          assert.ok((s.title + ' ' + s.artist).toLowerCase().includes(term.toLowerCase()))
        }
        if (!r.more) {
          assert.equal(r.total, ids.length)
          assert.ok(ids.length > 30)
          assert.equal(new Set(ids).size, ids.length)
          return ids.length + ' distinct videos / ' + page + ' pages'
        }
        assert.equal(r.songs.length, 30)
      }
      assert.fail('catalogue page limit')
    })
  }
  for (const tag of ['', '韩语', '音悦人']) {
    await counts('MV ' + (tag || 'hot'), async () => {
      const first = await browse('mvTop', tag)
      const ids = check(first.songs)
      if (first.more) ids.push(...check((await browse('mvTop', tag, 2)).songs))
      assert.equal(new Set(ids).size, ids.length)
      return [
        ids.length,
        'distinct',
        first.songs.filter((s) => s.remote.albumThumbUrl).length,
        'first-page covers'
      ].join(' ')
    })
  }
  await counts('direct MV, share, related, local favorites', async () => {
    const id = '7054020379878215680'
    const seed = await browse('mv', 'https://share.yinyuetai.com/#/home?id=' + id)
    assert.deepEqual(check(seed.songs), [id])
    for (const host of ['www.yinyuetai.com', 'yinyuetai.com', 'index.yinyuetai.com']) {
      assert.deepEqual(check(await adapter.search('https://' + host + '/watch/' + id, 1, task())), [id])
    }
    const related = check((await browse('related', 'video.' + id)).songs)
    assert.ok(!related.includes(id))
    const mine = check((await adapter.favoriteVideos(seed.songs, 1, task())).songs)
    assert.deepEqual(mine, related)
    return mine.length + ' related videos, sample used as local favorite'
  })
  await counts('curated playlists', async () => {
    const ids = new Set()
    let covers = 0
    for (let page = 1; page <= 5; page++) {
      const result = await browse('recommended', '', page)
      assert.equal(result.items.length, 4)
      assert.equal(result.more, page < 5)
      for (const item of result.items) {
        assert.equal(item.kind, 'playlist')
        assert.equal(item.source, 'YY')
        assert.ok(item.name)
        if (item.image) covers++
        assert.deepEqual(playlistInput(playlistLink('YY', item.id), 'NC'), { source: 'YY', id: item.id })
        ids.add(item.id)
      }
    }
    assert.equal(ids.size, 20)
    return ids.size + ' cards / ' + covers + ' covers'
  })
  for (const id of ['7098204220213551104', '7063457841679544320']) {
    await counts('playlist ' + id, async () => {
      assert.deepEqual(playlistInput('https://share.yinyuetai.com/#/plshatre?id=' + id, 'NC'), {
        source: 'YY',
        id
      })
      const info = await adapter.playlistInfo(id, task())
      assert.equal(info.item.id, id)
      const response = await direct('playlist/get?playlistId=' + id + '&size=100')
      const sample = json(await response.text()).data
      assert.equal(String(sample.id), id)
      const ids = []
      let pages = 0
      for (let p = 1; p <= 5; p++) {
        const r = await browse('playlistId', id, p)
        ids.push(...check(r.songs))
        pages++
        if (!r.more) break
      }
      assert.equal(info.tracks, ids.length)
      assert.deepEqual(
        ids,
        sample.videos.map((v) => String(v.id))
      )
      return ids.length + ' videos / ' + pages + ' pages in source order'
    })
  }
} finally {
  await server.close()
}

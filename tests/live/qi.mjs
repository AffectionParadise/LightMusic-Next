// Anonymous integration tests. No media is written to disk. Do not log exceptions or URLs.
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
let passed = 0,
  failed = 0
async function test(name, read) {
  try {
    const stats = await read()
    console.log('PASS', name, JSON.stringify(stats))
    passed++
  } catch (e) {
    failed++
    console.log(
      'FAIL',
      name,
      /^(schema \d+|schema id|restricted|HTTP \d+|id)$/.test(e.message) ? e.message : e.name
    )
    process.exitCode = 1
  }
}
async function prefix(response) {
  const reader = response.body.getReader()
  try {
    const parts = []
    let size = 0
    while (size < 8192) {
      const { done, value } = await reader.read()
      if (done) break
      parts.push(value.subarray(0, 8192 - size))
      size += parts.at(-1).length
    }
    return Buffer.concat(parts)
  } finally {
    await reader.cancel()
  }
}
try {
  const { sourceAdapter } = await load('services/sources/registry')
  const adapter = sourceAdapter('QI')
  const { discover } = await load('services/catalogue/discover')
  const { artistInfo } = await load('services/catalogue/artistInfo')
  const { playlistInfo } = await load('services/catalogue/playlistInfo')
  const { qiId } = await load('services/catalogue/qiDirectory')
  const { qiDetails } = await load('services/sources/qi/tracks')
  const { querySource, pageFor } = await load('services/providers')
  const { stream, lyrics } = await load('services/online')
  const { NotAvailable, resolveMedia } = await load('services/media/mediaSources')
  const { qiVideo, releaseVideos } = await load('services/media/qiVideo')
  const { albumInput } = await load('shared/album')
  const { artistInput } = await load('shared/artist')
  const { playlistInput, playlistLink } = await load('shared/playlist')
  const page = (kind, term = '', n = 1) => discover(kind, term, n, signal(), 'QI')
  const search = (term) => querySource('QI', term, 1, signal())
  const unique = (rows) => new Set(rows.map((t) => t.id)).size
  const clean = (result) =>
    assert.doesNotMatch(
      JSON.stringify(result),
      /(?:[?&](?:sign|xcode|token)=|"(?:path|allRate|trail_audio_info)":)/i
    )
  const mv = 'V10000010699'
  const album = 'P10004145875'
  const artist = 'A10135332'
  await test('official links', async () => {
    for (const host of ['music.91q.com', 'music.taihe.com']) {
      for (const [parse, path, id] of [
        [albumInput, 'album', album],
        [artistInput, 'artist', artist],
        [playlistInput, 'songlist', '309519']
      ])
        assert.deepEqual(parse('https://' + host + '/' + path + '/' + id, 'QI'), { source: 'QI', id })
    }
    assert.equal(playlistInput(playlistLink('QI', '309519'), 'QI').id, '309519')
    return 7
  })
  await test('old artist', async () => {
    const id = artistInput('https://music.taihe.com/artist/2517', 'QI').id
    const head = await artistInfo('QI', id, signal())
    assert.equal(head.item.id, 'A10047720')
    const songs = await page('artistId', id)
    assert.ok(songs.songs.length)
    return songs.songs.length
  })
  await test('old song', async () => {
    const [t] = await search('http://music.baidu.com/song/298400')
    assert.equal(t.remote.id, 'T10038946968')
    assert.equal(t.title, '我思念的城市')
    return true
  })
  for (const [kind, id, expected] of [
    ['album', '268275533', 'P10002161940'],
    ['song', '268275324', 'T10045899897']
  ]) {
    await test('legacy ' + kind + ' destination', async () => {
      assert.equal(await qiId(kind, id, signal()), expected)
      try {
        if (kind === 'album') assert.equal((await page('albumId', id)).album.item.id, expected)
        else assert.equal((await search('https://music.taihe.com/song/' + id))[0].remote.id, expected)
        return 'matched'
      } catch (e) {
        if (e.message !== 'schema 23010') throw e
        return 'mapped, unavailable (23010)'
      }
    })
  }
  await test('empty legacy mapping', async () => {
    await assert.rejects(qiId('song', '266069', signal()), /^Error: id$/)
    return 'no substitution'
  })
  await test('batch identity and duplicate order', async () => {
    const ids = ['T10064322141', 'T10045899897', 'T10064322160', 'T10064322141']
    const rows = await qiDetails(ids, signal())
    assert.deepEqual(
      rows.map((t) => t.TSID),
      [ids[0], ids[2], ids[3]]
    )
    return rows.length
  })
  await test('song search and suggestions', async () => {
    const songs = await search('赵雷')
    const hints = await adapter.hints('suggest', '赵雷', signal())
    assert.ok(
      hints.length &&
        songs.length &&
        songs.every((t) => t.remote.releaseId && t.remote.credits.length && t.duration)
    )
    clean(songs)
    return [songs.length, hints.length, songs.filter((t) => t.remote.isVip).length]
  })
  await test('overview', async () => {
    const r = await page('qiOverview', '赵雷')
    assert.ok(
      r.songs.length &&
        r.items.some((t) => t.kind === 'artist') &&
        r.items.some((t) => t.kind === 'album') &&
        !r.more
    )
    return [r.songs.length, r.items.length]
  })
  for (const [id, format] of [
    ['T10064322141', 'txt'],
    ['T10064322160', 'txt'],
    ['T10065719601', 'lrc'],
    ['T10038987124', 'lrc']
  ]) {
    await test('lyrics ' + id, async () => {
      const [t] = await search('https://music.taihe.com/song/' + id)
      const result = await lyrics(t, signal())
      assert.equal(result.format, format)
      assert.ok(result.lyric.trim().length > 0)
      return format
    })
  }
  await test('recommended playlists', async () => {
    const { items, more } = await page('recommended')
    assert.ok(
      items.length > 8 &&
        unique(items) === items.length &&
        items.every((t) => t.trackCount != null) &&
        more === false
    )
    return items.length
  })
  await test('category last page', async () => {
    const r = await page('hot', '华语', 4)
    assert.equal(r.total, 90 + r.items.length)
    assert.equal(r.more, false)
    assert.ok(r.items.every((t) => t.trackCount != null))
    return [r.items.length, r.total, r.more]
  })
  await test('playlist pages', async () => {
    const head = await playlistInfo('QI', '309519', signal())
    const p = await page('playlistId', '309519'),
      q = await page('playlistId', '309519', 2)
    assert.equal(unique([...p.songs, ...q.songs]), head.tracks)
    assert.ok(p.more && !q.more)
    return [p.songs.length, q.songs.length, head.tracks]
  })
  await test('artists and albums', async () => {
    const h = await artistInfo('QI', artist, signal())
    const songs = []
    for (let n = 1; n <= 3; n++) songs.push(...(await page('artistId', artist, n)).songs)
    const albums = await page('artistAlbumsId', artist)
    assert.equal(unique(songs), h.tracks)
    assert.equal(albums.items.length, h.albums)
    const list = await page('singers')
    assert.ok(list.more && list.total > list.items.length)
    return [h.tracks, h.albums, list.total]
  })
  await test('album enrichment', async () => {
    const r = await page('albumId', album)
    assert.equal(r.album.item.id, album)
    assert.ok(
      r.songs.length &&
        r.songs.every(
          (t) =>
            t.remote.releaseId === album && t.remote.credits.length && t.duration && t.remote.albumThumbUrl
        )
    )
    clean(r)
    return [r.songs.length, r.songs.filter((t) => t.remote.isrc).length]
  })
  await test('charts and hot songs', async () => {
    const r = await page('rank')
    assert.ok(r.items.length && r.items.every((t) => t.by))
    const p = await page('hotSongs'),
      q = await page('hotSongs', '', 2)
    assert.ok(p.more && q.songs.length)
    assert.equal(unique([...p.songs, ...q.songs]), p.songs.length + q.songs.length)
    return [r.items.length, p.songs.length, q.songs.length, p.total]
  })
  for (const kind of ['new', 'newAlbum', 'qiBanners', 'qiRadio', 'qiArtists', 'qiVideos', 'mvTop']) {
    await test(kind, async () => {
      const r = await page(kind)
      assert.ok(r.items.length + r.songs.length > 0)
      if (!['newAlbum', 'mvTop'].includes(kind)) assert.equal(r.more, false)
      if (kind === 'newAlbum') assert.ok(r.items.every((t) => t.trackCount != null))
      if (kind === 'qiRadio') assert.equal(unique(r.songs), r.songs.length)
      if (kind === 'qiVideos' || kind === 'mvTop') {
        const { qiVideoInfo } = await load('services/sources/qi/tracks')
        const complete = r.songs.filter((t) => t.duration > 0)
        assert.ok(complete.length && complete.every((t) => t.video && t.duration && t.remote.pubTime))
        for (const row of r.songs.filter((t) => !t.duration)) {
          assert.ok(row.video && row.remote.pubTime)
          assert.equal(row.duration, 0)
          await assert.rejects(qiVideoInfo(String(row.remote.id), signal()), /^Error: schema 23010$/)
          console.log('UNAVAILABLE', kind, 'duration 0, detail 23010')
        }
      }
      clean(r)
      return [r.items.length, r.songs.length]
    })
  }
  await test('MV recording choices', async () => {
    const [t] = await search('https://music.taihe.com/mv/' + mv)
    assert.equal(pageFor(t), 'https://music.91q.com/mv/' + mv)
    const result = await page('related', 'video.' + mv)
    assert.equal(unique(result.songs), 2)
    assert.equal(new Set(result.songs.map((t) => t.remote.releaseId)).size, 2)
    return result.songs.length
  })
  await test('VIP non-delivery', async () => {
    const [song] = await search('T10064322141')
    assert.equal(song.remote.isVip, 1)
    for (const purpose of ['play', 'download'])
      await assert.rejects(resolveMedia(song, signal(), 128000, purpose), NotAvailable)
    return 'play and download blocked'
  })
  await test('free audio prefix', async () => {
    const [song] = await search('T10065419896')
    const r = await stream(song, 'bytes=0-8191', signal(), 128000, 'play')
    const b = await prefix(r)
    assert.equal(b.length, 8192)
    assert.ok(b.subarray(0, 3).toString() === 'ID3' || (b[0] === 255 && (b[1] & 224) === 224))
    return [r.status, b.length]
  })
  await test('HLS first segment prefix', async () => {
    try {
      const [t] = await search(mv)
      const r = await qiVideo(t, 'index.m3u8', 720, signal())
      const rows = (await r.text()).split('\n').filter((line) => line.startsWith('light://'))
      assert.ok(rows.length)
      const part = await qiVideo(t, rows[0].split('/').at(-1), 720, signal(), 'bytes=0-8191')
      const b = await prefix(part)
      assert.equal(b.length, 8192)
      for (let i = 0; i < b.length; i += 188) assert.equal(b[i], 71)
      return [rows.length, part.status, b.length]
    } finally {
      releaseVideos()
    }
  })
} finally {
  await server.close()
}
console.log({ passed, failed })

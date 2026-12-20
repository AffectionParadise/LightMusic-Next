// Opt-in, anonymous. Only print counts and media types, never signed URLs or user content.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const vite = await createServer({
  configFile: false,
  envFile: false,
  server: { middlewareMode: true, ws: false, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
  logLevel: 'error'
})
const load = (name) => vite.ssrLoadModule('/src/services/' + name + '.ts')
const signal = () => AbortSignal.timeout(15000)
const failed = []
async function check(name, run) {
  try {
    const result = await run()
    console.log('PASS', name, result)
    return result
  } catch (error) {
    failed.push(name)
    console.log(
      'FAIL',
      name,
      /^(?:restricted|id|schema(?: [\w-]+)?|HTTP \d+)$/.test(error.message) ? error.message : error.name
    )
  }
}
try {
  const { discover } = await load('catalogue/discover')
  const { playlistInfo } = await load('catalogue/playlistInfo')
  const { artistInfo } = await load('catalogue/artistInfo')
  const { sheets } = await load('catalogue/sheets')
  const { search } = await load('sources/kg/search')
  const { lyrics } = await load('sources/kg/lyrics')
  const { stream } = await load('online')
  const page = (kind, term = '', p = 1) => discover(kind, term, p, signal(), 'KG')
  const stats = (songs) => {
    assert.ok(
      songs.length &&
        songs.every((t) => t.source === 'KG' && t.title && /^[a-f0-9]{32}$/i.test(t.remote?.hash))
    )
    return {
      rows: songs.length,
      albums: songs.filter((t) => t.album).length,
      credits: songs.filter((t) => t.remote.credits?.some((a) => Number(a.id) > 0)).length,
      high: songs.filter((t) => t.remote.hrHash).length
    }
  }
  let rank, book, mv, song
  const mix = '32155307'
  await check('search', async () => {
    const songs = await search('海阔天空', 1, signal())
    assert.ok(songs.some((t) => t.remote.kgMixId === mix))
    return stats(songs)
  })
  await check('charts', async () => {
    const d = await page('rank')
    for (const id of ['8888', '124354', '115076', '108338']) assert.ok(d.items.some((t) => t.id === id))
    return d.items.length
  })
  await check('featured charts and full historical issue', async () => {
    const picks = await page('kgChartsId', 'recommended')
    const current = await page('rankId', '8888')
    const issue = current.kg.periods[2]
    const first = await page('kgPeriodId', issue.id)
    const last = await page('kgPeriodId', issue.id, Math.ceil(first.total / 30))
    assert.ok(picks.items.length && first.kg.issue === issue.name && first.more && first.total > 30)
    assert.equal(last.more, false)
    assert.equal(last.songs.length, first.total % 30 || 30)
    return {
      featured: picks.items.length,
      issue: issue.id,
      total: first.total,
      first: stats(first.songs),
      last: last.songs.length
    }
  })
  await check('artist albums and alternate album catalogue', async () => {
    const partners = await page('kgCollaboratorsId', '6539')
    assert.ok(partners.items.length && partners.items.every((t) => t.id !== '6539'))
    const { liteAlbum } = await load('sources/kg/collections')
    const latest = await page('kgAlbumsId', '6539_1')
    const hot = await page('kgAlbumsId', '6539_3')
    const album = await liteAlbum('973001', 1, signal())
    assert.ok(latest.items.length && hot.items.length && album.album.item.id === '973001')
    return {
      partners: partners.items.length,
      latest: latest.items.length,
      hot: hot.items.length,
      album: stats(album.songs)
    }
  })
  for (const id of ['8888', '124354', '115076', '108338'])
    await check('chart ' + id, async () => {
      const d = await page('rankId', id)
      if (id === '8888') {
        rank = d.songs[0]
        assert.ok(d.total > 30 && d.more && d.kg?.issue && d.songs.some((t) => t.album))
        const tail = await page('rankId', id, Math.ceil(d.total / 30))
        assert.equal(tail.more, false)
        assert.equal(tail.songs.length, d.total % 30 || 30)
        console.log('tail', tail.total, tail.songs.length, tail.more)
      }
      return stats(d.songs)
    })
  for (const [kind, term] of [
    ['new', ''],
    ['lyricSearch', '原谅我这一生不羁放纵爱自由'],
    ['artistId', '6539'],
    ['kgRecentId', '6539']
  ]) {
    await check(kind, async () => {
      const d = await page(kind, term)
      const s = stats(d.songs)
      assert.ok(s.albums && s.credits)
      return s
    })
  }
  await check('album', async () => {
    const d = await page('albumId', '973001')
    song = d.songs.find((t) => t.remote.kgMixId === mix)
    assert.ok(
      song && d.album?.item.id === '973001' && d.songs.every((t) => t.remote.releaseId === '973001')
    )
    return stats(d.songs)
  })
  await check('artist', async () => {
    const info = await artistInfo('KG', '6539', signal())
    assert.ok(info.monthListeners && info.yearListeners && info.description)
    return { monthly: info.monthListeners, yearly: info.yearListeners }
  })
  const gid = 'collection_3_1863870844_4_0'
  await check('public playlist', async () => {
    const info = await playlistInfo('KG', gid, signal())
    assert.equal(info.item.id, gid)
    const first = await page('playlistId', gid)
    const second = await page('playlistId', gid, 2)
    const unavailable = first.kg.unavailable + second.kg.unavailable
    const tracks = [...first.songs, ...second.songs]
    assert.ok(first.more && second.more === false && info.tracks === tracks.length + unavailable)
    return { ...stats(tracks), unavailable, total: info.tracks }
  })
  await check('similar playlists', async () => {
    const d = await page('related', 'playlist.6353754')
    assert.ok(d.items.length && d.items.every((t) => t.id !== gid))
    return d.items.length
  })
  await check('versions', async () => {
    const d = await page('related', 'song.' + mix)
    assert.ok(d.kg.index.score && d.photos?.length && d.songs.every((t) => t.remote.id !== mix))
    assert.ok(d.kg.trend.length && d.kg.charts.length)
    return {
      versions: stats(d.songs).rows,
      portraits: d.photos.length,
      score: d.kg.index.score,
      days: d.kg.trend.length,
      charts: d.kg.charts.length
    }
  })
  await check('lyrics', async () => {
    const data = await lyrics(song, signal())
    assert.match(data?.lyric || '', /\[\d+:\d+/)
    return data.native.format
  })
  await check('comments', async () => {
    const d = await page('comments', 'hot.song.' + mix + '~' + song.remote.hash)
    assert.ok(d.topics?.length && d.classifications?.length)
    const floor = d.threads.find((t) => t.floor)?.floor
    const replies = await page('comments', floor.term)
    assert.ok(replies.threads.length)
    return {
      rows: d.threads.length,
      embedded: d.threads.filter((t) => t.replies.length).length,
      topics: d.topics.length,
      replies: replies.threads.length
    }
  })
  await check('tags', async () => {
    const d = await page('tags')
    assert.ok(d.notes.includes('学习'))
    const songs = await page('byTag', '学习')
    assert.ok(songs.items.length)
    return { tags: d.notes.length, items: songs.items.length }
  })
  await check('sheet catalogue', async () => {
    const t = { source: 'KG', remote: { id: '68435136', kgMixId: '68435136' } }
    const d = await sheets(t)
    assert.ok(d.rows.length && d.rows.every((x) => x.catalogueOnly) && !d.images.length)
    return d.rows.length
  })
  await check('score charts and recommendations', async () => {
    const counts = []
    for (const key of ['rank_1_0', 'rank_2_87898', 'rec_3_0', 'rec_4_0']) {
      const d = await page('kgSheetsId', key)
      assert.ok(d.kg.tags.length && d.songs.every((t) => t.remote.kgMixId))
      counts.push(stats(d.songs).rows)
    }
    return counts
  })
  await check('related videos', async () => {
    const d = await page('songVideosId', mix)
    mv = d.songs[0]
    assert.ok(mv?.video && mv.remote.albumThumbUrl)
    return d.songs.length
  })
  await check('verified video rendition lookup', async () => {
    const { get } = await load('catalogue/catalogue')
    const { videoFile } = await load('sources/kg/playback')
    const info = await get(
      'https://m.kugou.com/app/i/mv.php?cmd=100&ismp3=1&ext=mp4&hash=' + mv.remote.hash,
      signal()
    )
    const clip = info.mvdata.sq
    const file = await videoFile(clip.hash, Number(clip.filesize), 'play', signal())
    assert.ok(file.downurl)
    return Number(file.filesize)
  })
  for (const tag of ['18', '20', '23', '42419'])
    await check('videos ' + tag, async () => {
      const d = await page('kgVideosId', '6539_' + tag)
      assert.ok(d.songs.length && d.songs.every((t) => t.video))
      return d.total
    })
  await check('audiobooks', async () => {
    const books = await page('kgBooksId', '906')
    const search = await page('kgBookSearch', '三国演义')
    assert.ok(books.items.length && search.items.length)
    const first = await page('albumId', books.items[0].id)
    book = first.songs[0]
    assert.ok(book && first.album.item.id === books.items[0].id)
    return {
      books: books.items.length,
      search: search.items.length,
      chapters: first.total,
      rows: stats(first.songs).rows
    }
  })
  await check('book categories, cards and chapters', async () => {
    const books = await page('kgBooksId', '906')
    const counts = []
    for (const key of ['907', 'daily', 'week', books.kg.bookRanks[0].id]) {
      const d = await page('kgBooksId', key)
      assert.ok(d.items.length && d.kg.tags.some((t) => t.id === '907'))
      counts.push(d.items.length)
    }
    const chapters = await page('albumId', '73611840')
    const second = await page('albumId', '73611840', 2)
    assert.equal(chapters.songs[0].remote.kgMixId, '516369085')
    assert.equal(second.songs[0].trackNo, 31)
    assert.ok(chapters.album.description && chapters.total > 30)
    return { tags: books.kg.tags.length, counts, total: chapters.total }
  })
  // Request only a leading range through the normal player, with no third-party resolvers.
  for (const [name, t] of [
    ['song', rank],
    ['audiobook', book],
    ['video', mv]
  ])
    await check('media ' + name, async () => {
      const res = await stream(t, 'bytes=0-16383', signal(), t.video ? 480 : 128000)
      const reader = res.body.getReader()
      try {
        const { value } = await reader.read()
        const type = res.headers.get('content-type')?.split(';')[0]
        assert.ok(
          res.ok && value?.length && (t.video ? type?.startsWith('video/') : type?.startsWith('audio/'))
        )
        return { status: res.status, type, bytes: value.length }
      } finally {
        await reader.cancel()
      }
    })
} finally {
  await vite.close()
}
if (failed.length) process.exitCode = 1

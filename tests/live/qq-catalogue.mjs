// Anonymous, read-only checks. Do not print provider bodies, personal IDs or media URLs.
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import { setTimeout as pause } from 'node:timers/promises'

const server = await createServer({
  configFile: false,
  envFile: false,
  logLevel: 'silent',
  server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true, include: [] }
})
const load = (path) => server.ssrLoadModule('/src/services/' + path + '.ts')
const { discover } = await load('catalogue/discover')
const { playlistInfo } = await load('catalogue/playlistInfo')
const { qqBatch, enrich } = await load('catalogue/qqTracks')
const { qqSong } = await load('catalogue/catalogue')
const { sheets, sheetImage } = await load('catalogue/sheets')
const { artistInfo } = await load('catalogue/artistInfo')
const { stream } = await load('online')
const { NotAvailable } = await load('media/mediaPolicy')
const { lyrics } = await load('sources/qq/lyrics')
const { comments, qqCommentPage } = await load('catalogue/comments')
const song = '0039MnYb0qxYhV',
  artist = '0025NhlN2yWrP4',
  playlist = '7707261125',
  album = '000MkMni19ClKG'
const sample = () => qqSong({ mid: song, id: 97773, title: '晴天', interval: 269 })[0]
let failed = 0
async function test(name, run) {
  await pause(300)
  const signal = AbortSignal.timeout(15000)
  const page = (kind, term = '', n = 1) => discover(kind, term, n, signal, 'QQ')
  try {
    const result = await run(page, signal)
    console.log(name, JSON.stringify(result))
  } catch (e) {
    failed++
    console.log(
      name,
      'failed',
      e.name,
      /^(schema( \d+)?|HTTP \d+|restricted|source|id)$/.test(e.message) ? e.message : e.cause?.code || ''
    )
  }
}
try {
  await test('batch', async (_, s) => {
    const t = sample(),
      old = t.id
    t.remote.id = '97773'
    await enrich([t], s)
    assert(
      t.id === old && t.remote.id === song && t.remote.mediaMid && t.remote.releaseId === album && t.artist
    )
    const mids = await qqBatch([song, '000yg6pd41Ysc5', '0008rnAh3oSbcW'], false, s)
    assert(mids.get(song)?.id === 97773)
    return [mids.size, t.duration, !!t.remote.mvId]
  })
  await test('album', async (page) => {
    const a = await page('albumId', '8220'),
      b = await page('albumId', album)
    assert(a.album?.item.name === '叶惠美' && a.songs.length === 11)
    assert.deepEqual(
      a.songs.map((x) => x.id),
      b.songs.map((x) => x.id)
    )
    return [a.total, b.total, a.more]
  })
  await test('playlist', async (page, s) => {
    const info = await playlistInfo('QQ', playlist, s)
    const pages = []
    const all = []
    for (let i = 1; i <= 3; i++) {
      const d = await page('playlistId', playlist, i)
      pages.push([d.songs.length, d.more])
      all.push(...d.songs.map((t) => t.id))
      if (!d.more) break
    }
    assert(info.ownerId && pages[0][0] > 0 && all.length === info.tracks && !pages.at(-1)[1])
    return [!!info.ownerId, info.tracks, pages]
  })
  for (const [i, mid] of [song, '000yg6pd41Ysc5', '0008rnAh3oSbcW'].entries()) {
    await test('related ' + i, async (page) => {
      const d = await page('related', 'song.' + mid)
      assert(d.songs.length && d.items.length && d.songs.every((t) => t.remote.id !== mid))
      const ids = d.items.map((t) => t.id)
      const other = i === 0 ? await page('qqLists', [mid, ...ids].join(',')) : undefined
      assert(!other?.items.some((t) => ids.includes(t.id)))
      return [d.songs.length, d.items.length, other?.items.length]
    })
  }
  await test('versions', async (page) => {
    const d = await page('qqVersionsId', song)
    assert(d.songs.length && d.songs.every((t) => t.remote.id !== song))
    return d.songs.length
  })
  await test('credits', async (page) => {
    const rows = (await page('qqCreditsId', song)).notes
    const keys = [
      'company',
      'pub_time',
      'lan',
      'genre',
      'tags',
      'fans',
      'comments',
      '作词',
      '作曲',
      'annotations'
    ].filter((key) => rows.some((t) => t.startsWith(key + '\t')))
    assert(keys.includes('作曲') && keys.includes('fans') && keys.includes('comments'))
    return [rows.length, keys]
  })
  await test('moments', async (page) => {
    const d = await page('qqMomentsId', song)
    assert(d.notes.length)
    return d.notes.length
  })
  await test('comments', async (_, s) => {
    const lengths = []
    for (const term of [
      'new.song.97773',
      'hot.song.97773',
      'new.album.' + album,
      'new.video.w0026q7f01a'
    ]) {
      const r = await comments('QQ', term, 1, s)
      lengths.push(r.threads.length)
    }
    assert(lengths.every(Boolean))
    return lengths
  })
  for (const hot of [true, false]) {
    await test(hot ? 'community hot' : 'community new', async (_, s) => {
      const first = await qqCommentPage('97773', 1, hot, s)
      assert(first.threads.length && first.cursor)
      const second = await comments('QQ', (hot ? 'hot' : 'new') + '.song.97773.' + first.cursor, 2, s)
      const ids = new Set(first.threads.map((t) => t.id))
      assert(second.threads.some((t) => !ids.has(t.id)))
      return [
        first.threads.length,
        second.threads.length,
        second.threads.filter((t) => ids.has(t.id)).length
      ]
    })
  }
  await test('profile', async (_, s) => {
    const data = await artistInfo('QQ', artist, s)
    assert(data.tags.includes('1979-01-18') && !data.tags.some((t) => /^[0-9,]+$/.test(t)))
    return [!!data.item.name, data.tags.length]
  })
  await test('sheets', async (_, s) => {
    const t = sample()
    const rows = (await sheets(t)).rows
    const id = rows.find((t) => t.pages > 0).id
    const { images } = await sheets(t, id)
    const url = sheetImage(images[0].split('/').at(-1))
    const r = await fetch(url, { signal: s, redirect: 'error', method: 'HEAD' })
    assert(r.ok && r.headers.get('content-type') === 'image/jpeg')
    return [rows.length, images.length, r.status]
  })
  await test('lyrics', async (_, s) => {
    const d = await lyrics(sample(), s)
    assert(/\[\d+:\d+/.test(d.lyric))
    return [d.format, d.lyric.split('\n').length]
  })
  for (const [kind, term] of [
    ['artistPhotosId', artist],
    ['artistAlbumsId', artist],
    ['artistVideosId', artist],
    ...[0, 1, 11].map((type) => ['qqAlbumsId', artist + '_' + type]),
    ['qqVideosId', artist + '_1'],
    ['songVideosId', song],
    ['qqSongsId', 'w0026q7f01a'],
    ['rankId', '26'],
    ['qqFeed', ''],
    ['qqRadar', ''],
    ['artist', '周杰伦'],
    ['album', '周杰伦'],
    ['user', '周杰伦'],
    ['playlist', '周杰伦'],
    ['mv', '周杰伦'],
    ['lyricSearch', '故事的小黄花'],
    ['suggest', '周杰伦'],
    ['programSearch', '故事'],
    ['qqShowSearch', '故事']
  ]) {
    await test(kind + (kind === 'qqAlbumsId' ? ' ' + term.split('_')[1] : ''), async (page) => {
      const d = await page(kind, term)
      const n = d.songs.length + d.items.length + (d.photos?.length || 0) + (d.notes?.length || 0)
      assert(n > 0)
      if (kind === 'artistVideosId' || kind === 'qqVideosId') assert(d.songs.some((t) => t.artist))
      if (kind === 'artist') assert(d.items.some((t) => t.trackCount && t.albumCount && t.mvCount))
      if (
        kind === 'rankId' ||
        kind === 'qqRadar' ||
        kind === 'artistAlbumsId' ||
        kind === 'artistVideosId'
      ) {
        const next = await page(kind, term, 2)
        const ids = new Set([...d.items, ...d.songs].map((t) => t.id))
        const unique = [...next.items, ...next.songs].filter((t) => !ids.has(t.id))
        assert(unique.length > 0)
        if (kind === 'rankId')
          assert(
            d.chart[d.songs[0].id].rank === 1 && d.total > 0 && next.chart[next.songs[0].id].rank === 31
          )
        return {
          n,
          total: d.total,
          second: unique.length,
          artists: d.songs.filter((t) => t.artist).length,
          categories: d.categories?.length
        }
      }
      if (kind === 'qqShowSearch' || kind === 'programSearch') {
        const next = await page(kind, term, 2)
        const ids = new Set([...d.songs, ...d.items].map((t) => t.id))
        assert([...next.songs, ...next.items].some((t) => !ids.has(t.id)))
        if (d.items.length) {
          const first = await page('albumId', d.items[0].id)
          assert(first.songs.length && first.songs.every((t) => t.remote.releaseId === d.items[0].id))
          return [n, next.items.length, first.songs.length, first.total]
        }
        return [n, next.songs.length]
      }
      return {
        n,
        total: d.total,
        more: d.more,
        artists: d.songs.filter((t) => t.artist).length,
        categories: d.categories?.length,
        counts: d.items.filter((t) => t.trackCount != null || t.userStats?.fans != null).length
      }
    })
  }
  if (process.argv.includes('--media')) {
    for (const [kind, term, index] of [
      ['albumId', album, 2],
      ['songVideosId', song, 0],
      ['programSearch', '故事', 0]
    ]) {
      await test('media ' + kind, async (page, s) => {
        const t = (await page(kind, term)).songs[index]
        assert(t)
        try {
          const response = await stream(t, 'bytes=0-4095', s, t.video ? 480 : 128000, 'play', false, false)
          const reader = response.body.getReader()
          try {
            const { value } = await reader.read()
            assert(value?.length)
            return [response.status, value.length]
          } finally {
            await reader.cancel()
          }
        } catch (e) {
          if (e instanceof NotAvailable) return ['unavailable', e.detail]
          throw e
        }
      })
    }
  }
} finally {
  await server.close()
}
if (failed) process.exitCode = 1

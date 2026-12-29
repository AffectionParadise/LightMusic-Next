import { it, expect, vi, afterEach } from 'vitest'
import { discover, type Kind } from '../../src/services/catalogue/discover'
import { mediaHost, NotAvailable } from '../../src/services/media/mediaSources'
import { search, stream, decodeSongs } from '../../src/services/online'
import { remoteTrack } from '../../src/services/providers'
import { backup, decode } from '../../src/core/legacy'
import { entityKey } from '../../src/shared/model'
import { sourceIndex } from '../../src/shared/sources'
import { supports, sourcesFor, pageable } from '../../src/shared/catalogue'
const signal = () => new AbortController().signal
afterEach(() => vi.unstubAllGlobals())
const item = { id: 123, name: '示例', title: '示例' }
it('keeps NetEase voice search, recommendations, playback, comments and navigation IDs separate', async () => {
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    const u = new URL(url)
    expect(u.pathname).toBe('/api/search/voice/get')
    expect(options.method).toBe('POST')
    const params = new URLSearchParams(String(options.body))
    expect(params.get('keyword')).toBe('音乐 & 旅行')
    expect(params.get('limit')).toBe('20')
    expect(params.get('offset')).toBe('20')
    return Response.json({
      code: 200,
      data: {
        totalCount: 41,
        resources: [
          {
            baseInfo: {
              id: 8,
              name: '一路向北',
              dj: { userId: 64, nickname: '主持人' },
              radio: { id: 12, name: '旅途电台' },
              mainSong: { id: 17, duration: 62300 }
            }
          }
        ]
      }
    })
  })
  expect(pageable('NC', 'programSearch')).toBe(true)
  const page = await discover('programSearch', '音乐 & 旅行', 2, signal())
  expect(page).toMatchObject({
    total: 41,
    more: true,
    items: [],
    songs: [
      {
        artist: '主持人',
        album: '旅途电台',
        duration: 62.3,
        remote: { id: '17', programId: 8, releaseId: 12, credits: [{ id: 64, name: '主持人' }] }
      }
    ]
  })
})
it('aggregates only searchable program services and keeps available results on partial failure', async () => {
  expect(sourcesFor('programSearch').sort()).toEqual(['ME', 'NC', 'QQ', 'XM'])
  vi.stubGlobal('fetch', async (url: string) => {
    const u = new URL(url)
    if (u.hostname === 'music.163.com') throw Error('timeout')
    if (u.hostname === 'u.y.qq.com')
      return Response.json({ code: 0, req: { code: 0, data: { body: {
        song: { list: [{mid:'showMID', title:'夜晚电台', interval:501}] }
      } } } })
    if (u.searchParams.get('kw') === '夜晚')
      return Response.json({
        data: {
          track: {
            docs: [{ id: 6, title: '夜晚故事', uid: 29, nickname: '北方', albumId: 72, albumTitle: '夜晚' }]
          }
        }
      })
    if (u.searchParams.get('s') === '夜晚')
      return Response.json({
        info: { Datas: [{ id: 7, soundstr: '夜晚的风', user_id: 12, username: '南方' }] }
      })
    throw Error('unexpected source')
  })
  const result = await discover('programSearch', '夜晚', 1, signal(), 'ALL')
  expect(result.failed).toEqual(['NC'])
  expect(result.songs.map((t) => t.source).sort()).toEqual(['ME', 'QQ', 'XM'])
  await expect(discover('programSearch', '夜晚', 1, signal(), 'KG')).rejects.toThrow('source')
})
it('pairs each Kugou singer and the album with their own IDs', () => {
  const song = {
    ID: 4,
    SongName: '合唱',
    AlbumName: '同行',
    AlbumID: 81,
    SingerName: '甲、乙',
    Duration: 90,
    FileHash: 'abc'
  }
  for (const ids of [
    {
      Singers: [
        { id: 1, name: '甲' },
        { id: 2, name: '乙' }
      ]
    },
    { SingerId: [1, 2] }
  ]) {
    expect(decodeSongs('KG', { data: { lists: [{ ...song, ...ids }] } })[0].remote).toMatchObject({
      releaseId: '81',
      credits: [
        { id: '1', name: '甲' },
        { id: '2', name: '乙' }
      ]
    })
  }
  const solo = { ...song, SingerName: 'AC/DC', SingerId: [22] }
  expect(decodeSongs('KG', { data: { lists: [solo] } })[0].remote?.credits).toEqual([
    { id: '22', name: 'AC/DC' }
  ])
})
it('reads published Kugou MV metadata separately from search results', async () => {
  const hash = 'a'.repeat(32)
  const video = {
    videoname: '秋风',
    duration: 270120,
    mvhash: hash,
    publish: '2024-11-12 00:00:00',
    img: 'http://imge.kugou.com/mvhdpic/{size}/test.jpg',
    authors: [
      { singername: '甲', singerid: 12 },
      { singername: '乙', singerid: 13 }
    ]
  }
  vi.stubGlobal('fetch', async (url: string) => {
    const u = new URL(url)
    if (u.pathname.endsWith('/search/mv'))
      return Response.json({ status: 1, data: { info: [{ filename: '秋风', duration: 270, hash }] } })
    expect(u.searchParams.get('id')).toBe('91')
    expect(u.searchParams.get('sort')).toBe('1')
    expect(u.searchParams.get('page')).toBe('2')
    const future = { ...video, mvhash: 'b'.repeat(32), publish: '2999-12-31 00:00:00' }
    return Response.json({
      status: 1,
      data: { info: [future, video, video, { ...video, mvhash: '' }], total: 59 }
    })
  })
  const result = await discover('mvTop', '', 2, signal(), 'KG')
  expect(result.more).toBe(false)
  expect(result.songs).toHaveLength(1)
  expect(result.songs[0]).toMatchObject({
    video: true,
    title: '秋风',
    artist: '甲 / 乙',
    duration: 270.12,
    remote: {
      hash,
      albumThumbUrl: 'https://imge.kugou.com/mvhdpic/400/test.jpg',
      credits: [
        { id: '12', name: '甲' },
        { id: '13', name: '乙' }
      ]
    }
  })
  expect((await discover('mv', '秋风', 1, signal(), 'KG')).songs[0].duration).toBe(270)
})
const cases: [string, Kind, unknown][] = [
  ['NC', 'rank', { code: 200, list: [item] }],
  ['KG', 'rank', { status: 1, data: { info: [{ rankid: 123, rankname: '示例' }] } }],
  [
    'QQ',
    'rank',
    { code: 0, req: { code: 0, data: { group: [{ toplist: [{ topId: 123, title: '示例' }] }] } } }
  ],
  ['KW', 'rank', { child: [{ sourceid: 123, name: '示例' }] }],
  [
    'MG',
    'rank',
    { code: '000000', data: { contents: [{ contents: [{ rankId: 123, rankName: '示例' }] }] } }
  ],
  ['ME', 'rank', { info: [{ album: item }] }],
  ['XM', 'hotRadio', { ret: 200, data: { albums: [{ albumId: 123, title: '示例' }] } }],
  ['QI', 'rank', { data: [{ bdid: '123', title: '示例' }] }],
  ['LZ', 'newAlbum', { items: [item] }],
  ['DT', 'newAlbum', { data: { object_list: [{ album: item }] } }],
  ['BI', 'recommended', { data: { data: [{ menuId: 123, title: '示例' }] } }],
  ['DB', 'newAlbum', '<a href="/subject/123/">示例</a>'],
  ['FS', 'recommended', '<a href="/34/dj/abc31.html">示例</a>'],
  ['QS', 'album', { result_groups: [{ data: [{ entity: { album: item } }] }] }]
]
it.each(cases)('preserves the source on %s tiles', async (source, kind, data) => {
  vi.stubGlobal('fetch', async () => (typeof data === 'string' ? new Response(data) : Response.json(data)))
  // 查询使用关键词，默认推荐流没有选定分类。
  const page = await discover(kind, kind === 'album' ? '示例' : '', 1, signal(), source)
  expect(page.items[0]).toMatchObject({ source, name: '示例', id: source === 'FS' ? '34_abc31' : '123' })
})
const songs: [string, Kind, unknown, string?][] = [
  ['HF', 'new', '<a href="music/123">原唱 - 示例</a>'],
  ['GG', 'new', '<li class="thread"><a href="thread-123.htm">原唱《示例》[FLAC]</a></li>'],
  ['FA', 'hotSongs', '<audio src="https://www.chatcyf.com/music/example.mp3" title="示例"></audio>'],
  ['YY', 'mv', { data: [item] }],
  ['HK', 'mvTop', { apiData: { response: { video: [{ vid: '123', title: '示例' }] } } }],
  ['BI', 'mvTop', { code: 0, data: { list: [{ bvid: 'BV123', title: '示例' }] } }],
  ['KW', 'rankId', { musiclist: [{ ...item, duration: 11, song_duration: 180 }] }],
  ['KG', 'playlistId', { status: 1, data: { info: [{ hash: 'a'.repeat(32), filename: '原唱 - 示例' }] } }],
  [
    'QQ',
    'artistId',
    { code: 0, req: { code: 0, data: {
      singerId: 123, singerMid: 'singer_test', songList: [{ songInfo: { mid: 'mid', title: '示例' } }]
    } } },
    'singer_test'
  ],
  ['ME', 'radioId', { info: { episodes: { episode: [{ sound_id: '123', name: '示例' }] } } }],
  ['MG', 'playlistId', { code: '000000', list: [{ copyrightId: '123', songName: '示例' }] }],
  ['QS', 'rankId', { chart: { track_ranks: [{ track: item }] } }]
]
it.each(songs)('maps %s recordings to source numbers', async (source, kind, data, term) => {
  vi.stubGlobal('fetch', async () => (typeof data === 'string' ? new Response(data) : Response.json(data)))
  const { songs } = await discover(
    kind,
    term ?? (kind.endsWith('Id') || kind === 'mv' ? '123' : ''),
    1,
    signal(),
    source
  )
  expect(songs[0]).toMatchObject({ source, title: '示例', remote: { source: sourceIndex(source) } })
  if (source === 'KW') expect(songs[0].duration).toBe(180)
  if (source === 'KG') expect(songs[0].remote?.hash).toBe('a'.repeat(32))
})
it('QQ 歌手详情拒绝其他歌手的曲目，即使曲目列表格式正确', async () => {
  const songList = [{ songInfo: { mid: 'song_test', title: '示例' } }]
  vi.stubGlobal('fetch', async () => Response.json({
    code: 0, req: { code: 0, data: { singerId: 456, singerMid: 'other_singer', songList } }
  }))
  for (const id of ['123', 'singer_test'])
    await expect(discover('artistId', id, 1, signal(), 'QQ')).rejects.toThrow('schema id')
})

it('keeps same-id cross-source favorites distinct through Java export and removal', () => {
  const raw = {
    playlistCollection: [
      { ...item, source: 0 },
      { ...item, source: 1 },
      { ...item, source: 88 },
      { ...item, id: '123ABC', source: 2 }
    ]
  }
  const data = decode(Buffer.from(JSON.stringify(raw)), false)
  expect(data.favorites.map(entityKey)).toEqual(['playlist-123', 'KG-playlist-123', 'QQ-playlist-123ABC'])
  const saved = JSON.parse(backup(data.lists, data.tracks, data.other, data.favorites.slice(1)))
  expect(saved.playlistCollection.map((r: { source: number }) => r.source)).toEqual([1, 2, 88])
})
it('interleaves aggregate results, keeps station failures separate and rejects unrelated IDs', async () => {
  const fn = vi.fn(async (url: string) => {
    if (url.includes('music.163.com'))
      return Response.json({ code: 200, list: [item, { ...item, id: 124 }] })
    if (url.includes('kugou.com')) return Response.json(cases[1][2])
    return new Response(null, { status: 403 })
  })
  vi.stubGlobal('fetch', fn)
  const data = await discover('rank', '', 1, signal(), 'ALL')
  expect(data.items.slice(0, 2).map(entityKey)).toEqual(['rank-123', 'KG-rank-123'])
  expect(data.failed).toContain('QQ')
  expect(supports('YY', 'album')).toBe(false)
  fn.mockClear()
  await expect(discover('playlistId', '123', 1, signal(), 'ALL')).rejects.toThrow()
  await expect(discover('albumId', 'a?b', 1, signal(), 'KG')).rejects.toThrow()
  expect(fn).not.toHaveBeenCalled()
})
it('uses the alternate public QS search when the primary response is empty and retains exact IDs', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(new Response(''))
      .mockResolvedValueOnce(
        new Response(
          '{"data":{"list":[{"item_id":9411111111111111111,"title":"示例","author_info":{"name":"音"}}]}}'
        )
      )
  )
  const data = await search('示例', 'QS', 1, signal())
  expect(data[0].remote?.id).toBe('9411111111111111111')
})
it('isolates media hosts across providers and refuses credentials and private redirects', () => {
  expect(mediaHost('QQ', new URL('https://a.qqmusic.qq.com/a'))).toBe(true)
  for (const url of [
    'https://cdn.music.126.net/a',
    'https://qqmusic.qq.com.invalid/a',
    'https://bad@a.qqmusic.qq.com/a',
    'http://a.qqmusic.qq.com/a',
    'https://127.0.0.1/'
  ])
    expect(mediaHost('QQ', new URL(url))).toBe(false)
})
it('separates public QQ playback from download permissions', async () => {
  const song = remoteTrack('QQ', 'abcd', 'test', 'artist')[0]
  song.remote!.payDown = 1
  song.remote!.mediaMid = 'sampleMid'
  const fn = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        code: 0,
        req: { code: 0, data: { sip: ['https://a.qqmusic.qq.com/'], midurlinfo: [{ purl: 'demo.m4a' }] } }
      })
    )
    .mockResolvedValueOnce(
      new Response('0000ftypdemo', {
        status: 206,
        headers: { 'content-type': 'application/octet-stream', 'content-range': 'bytes 0-11/1024' }
      })
    )
  vi.stubGlobal('fetch', fn)
  const response = await stream(song, 'bytes=0-11', signal())
  expect(response.headers.get('content-type')).toBe('audio/mp4')
  expect(fn.mock.calls[1][1].headers.Range).toBe('bytes=0-11')
  fn.mockResolvedValueOnce(
    Response.json({
      code: 0,
      req: { code: 0, data: { midurlinfo: [{ songmid: 'abcd', canDownload: 0 }] } }
    })
  )
  await expect(stream(song, null, signal(), 128000, 'download')).rejects.toThrow(NotAvailable)
  expect(fn).toHaveBeenCalledTimes(3)
  fn.mockResolvedValueOnce(
    Response.json({
      code: 0,
      req: {
        code: 0,
        data: {
          sip: ['https://a.qqmusic.qq.com/'],
          midurlinfo: [{ songmid: 'abcd', result: 0, purl: 'play.m4a' }]
        }
      }
    })
  )
  await expect(stream(song, null, signal(), 128000, 'download')).rejects.toMatchObject({ detail: 'audio-download' })
  expect(fn).toHaveBeenCalledTimes(4)
})
it('rejects short KW previews without fetching media', async () => {
  const song = remoteTrack('KW', '123', 'test', 'artist', '', 180)[0]
  const fn = vi.fn(async () =>
    Response.json({ data: { url: 'https://cdn.kuwo.cn/demo.mp3', duration: 30, bitrate: 128 } })
  )
  vi.stubGlobal('fetch', fn)
  await expect(stream(song, null, signal())).rejects.toThrow(NotAvailable)
  expect(fn).toHaveBeenCalledTimes(1)
})
it('never downloads a video without BI download permission', async () => {
  const song = remoteTrack('BI', 'BVabc', 'test', 'artist', '', 180, true)[0]
  const fn = vi.fn(async () => Response.json({ data: { cid: 4, rights: { download: 0, pay: 0 } } }))
  vi.stubGlobal('fetch', fn)
  await expect(stream(song, null, signal(), 720, 'download')).rejects.toMatchObject({ detail: 'video-download' })
  expect(fn).toHaveBeenCalledTimes(1)
})
it('refreshes expired playback links and keeps download and quality choices independent', async () => {
  const t = remoteTrack('NC', '21', 'example', 'artist')[0]
  let lookups = 0,
    served = 0
  vi.stubGlobal('fetch', async (raw: string | URL) => {
    if (String(raw).includes('player/url')) {
      lookups++
      return Response.json({
        data: [
          {
            url: 'https://a.music.126.net/m' + lookups + '.mp3',
            type: 'mp3',
            code: 200,
            freeTrialInfo: null
          }
        ]
      })
    }
    served++
    if (served === 3) return new Response(null, { status: 403 })
    return new Response('ID3-test', { headers: { 'Content-Type': 'audio/mpeg' } })
  })
  for (const [rate, purpose, count] of [
    [128000, 'play', 1],
    [128000, 'play', 1],
    [128000, 'play', 2],
    [320000, 'play', 3],
    [320000, 'download', 4],
    [320000, 'download', 5]
  ] as const) {
    const r = await stream(t, null, signal(), rate, purpose, true)
    expect(lookups).toBe(count)
    await r.body?.cancel()
  }
})
it('rejects HTML served as octet-stream and preserves the sniffed first audio bytes', async () => {
  const t = remoteTrack('KG', 'a'.repeat(32), 'sample', 'artist')[0]
  let payload = '<html>login</html>'
  vi.stubGlobal('fetch', async (raw: string | URL) =>
    String(raw).includes('getSongInfo')
      ? Response.json({ status: 1, url: 'https://cdn.kugou.com/t.mp3' })
      : new Response(payload, { headers: { 'Content-Type': 'application/octet-stream' } })
  )
  await expect(stream(t, null, signal())).rejects.toThrow(NotAvailable)
  payload = 'ID3-test-stream-123'
  const response = await stream(t, null, signal())
  expect(response.headers.get('content-type')).toBe('audio/mpeg')
  expect(await response.text()).toBe(payload)
})
it('refuses off-site catalogue redirects', async () => {
  const fn = vi.fn(async () => Response.redirect('https://example.org/unrelated'))
  vi.stubGlobal('fetch', fn)
  await expect(discover('rank', '', 1, signal(), 'KG')).rejects.toThrow('restricted')
  expect(fn).toHaveBeenCalledTimes(1)
})
it('selects a verified alternate video CDN without ever contacting the untrusted primary', async () => {
  const song = remoteTrack('BI', 'BVxyz', 'test', 'artist', '', 200, true)[0]
  const fn = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: { cid: 5, rights: { pay: 0, download: 1 } } }))
    .mockResolvedValueOnce(
      Response.json({
        data: {
          wbi_img: {
            img_url: 'https://i0.hdslb.com/bfs/wbi/' + 'a'.repeat(32) + '.png',
            sub_url: 'https://i0.hdslb.com/bfs/wbi/' + 'b'.repeat(32) + '.png'
          }
        }
      })
    )
    .mockResolvedValueOnce(
      Response.json({
        data: {
          timelength: 200000,
          durl: [
            { url: 'https://invalid.example/video', backup_url: ['https://sample.bilivideo.com/clip1.mp4'] }
          ]
        }
      })
    )
    .mockResolvedValueOnce(new Response('sample', { headers: { 'content-type': 'video/mp4' } }))
  vi.stubGlobal('fetch', fn)
  await stream(song, null, signal(), 720)
  expect(fn).toHaveBeenCalledTimes(4)
  const videoRequest = new URL(fn.mock.calls[2][0])
  expect(videoRequest.pathname).toBe('/x/player/wbi/playurl')
  expect(videoRequest.searchParams.get('qn')).toBe('64')
  expect(videoRequest.searchParams.get('fnval')).toBe('1')
  expect(fn.mock.calls[3][0].hostname).toBe('sample.bilivideo.com')
})
it('loads public QQ and Migu radio songs with source-scoped identities', async () => {
  const req = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ code: 0, req: { code: 0, data: { tracks: [{ mid: '123', title: '录音' }] } } })
    )
    .mockResolvedValueOnce(
      Response.json({ code: '000000', data: { songItems: [{ copyrightId: '123', songName: '录音' }] } })
    )
  vi.stubGlobal('fetch', req)
  const qq = await discover('radioId', '123', 1, signal(), 'QQ')
  const mg = await discover('radioId', '123', 1, signal(), 'MG')
  expect(qq.songs[0].id).not.toBe(mg.songs[0].id)
  expect(mg.songs[0].title).toBe(qq.songs[0].title)
})
it('reads only literal singer fields from Kuwo without executing scripts', async () => {
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(
        '<script>throw Error();data={artistList:[{artistFans:2,name:"歌手",id:34},{name:getName(),id:35}]}</script>'
      )
  )
  const result = await discover('singers', '', 1, signal(), 'KW')
  expect(result.items).toMatchObject([{ source: 'KW', name: '歌手', id: '34' }])
})
it('keeps FA music and video in different media namespaces', async () => {
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(
        '<div class="post list"><div class="con"><h3><a href="/topics/17/">音乐会</a></h3></div></div>'
      )
  )
  const result = await discover('mvTop', '', 1, signal(), 'FA')
  expect(result.songs[0]).toMatchObject({ title: '音乐会', video: true })
  expect(result.songs[0].id).not.toBe(remoteTrack('FA', 17, '音乐会', '作者')[0].id)
})

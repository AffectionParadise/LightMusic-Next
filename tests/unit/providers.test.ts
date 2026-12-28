import { it, expect, vi, afterEach } from 'vitest'
import { search, stream } from '../../src/services/online'
import { channels, songChannels, type SourceId } from '../../src/shared/sources'
import { remoteTrack } from '../../src/services/providers'
const row = { id: '12', name: '夜曲', title: '夜曲', artist: '原唱' }
const fixtures: Record<SourceId, unknown> = {
  NC: { result: { songs: [{ ...row, ar: [{ name: '原唱' }] }] } },
  KG: {
    data: {
      lists: [{ ID: 12, SongName: row.title, SingerName: '原唱', FileHash: '0'.repeat(32), Duration: 120 }]
    }
  },
  QQ: { req: { data: { body: { song: { list: [{ ...row, mid: '12', singer: [{ name: '原唱' }] }] } } } } },
  KW: "{abslist:[{MUSICRID:'MUSIC_12',SONGNAME:'夜曲',ARTIST:'原唱'}]}",
  MG: { songResultData: { resultList: [{ copyrightId: '12', songName: '夜曲' }] } },
  XM: { data: { track: { docs: [row] } } },
  QI: { data: { typeTrack: [{ ...row, TSID: '12' }] } },
  ME: { info: { Datas: [{ id: 12, soundstr: '夜曲' }] } },
  HK: { data: { list: [row] } },
  DB: { items: ['<div class="result"><h3><a onclick="sid: 12">夜曲</a></h3></div>'] },
  DT: { data: { object_list: [row] } },
  BI: { code: 0, data: { result: [{ bvid: 'BV12', title: '<em>夜曲</em>' }] } },
  HF: '<a href="/music/12">原唱 - 夜曲</a>',
  GG: '<li class="thread"><a href="/thread-12.htm">原唱 - 夜曲</a></li>',
  FS: { list: [{ songId: 12, type: 'fc', songName: '夜曲' }] },
  YY: { data: [row] },
  FA: '<audio title="夜曲" src="https://www.chatcyf.com/music/test.mp3"></audio>',
  LZ: { items: [row] },
  // 仅验证离线目录解析。虚构的文件与许可字段不能用作真实下载证据。
  WM: {
    query: { pages: [{
      pageid: 12, ns: 6, title: 'File:Fixture.flac',
      imageinfo: [{
        url: 'https://upload.wikimedia.org/wikipedia/commons/0/00/Fixture.flac',
        mime: 'audio/x-flac', duration: 120, size: 2048, sha1: '0'.repeat(40),
        extmetadata: {
          ObjectName: { value: row.title },
          LicenseShortName: { value: 'CC0' },
          LicenseUrl: { value: 'https://creativecommons.org/publicdomain/zero/1.0/' }
        }
      }]
    }] }
  },
  QS: { result_groups: [{ data: [{ entity: { track: row } }] }] }
}
afterEach(() => vi.unstubAllGlobals())
it.each(Object.keys(channels) as SourceId[])(
  'decodes a public %s response with the original source number',
  async (key) => {
    const data = fixtures[key]
    vi.stubGlobal('fetch', async (url: string) => {
      if (key === 'BI') {
        const u = new URL(url)
        if (u.pathname === '/x/web-interface/nav') {
          const image = (c: string) => 'https://i0.hdslb.com/bfs/wbi/' + c.repeat(32) + '.png'
          return Response.json({ data: { wbi_img: { img_url: image('a'), sub_url: image('b') } } })
        }
        expect(u.pathname).toBe('/x/web-interface/wbi/search/type')
        expect(u.searchParams.get('w_rid')).toMatch(/^[a-f0-9]{32}$/)
        expect(u.searchParams.get('keyword')).toBe('夜曲')
      }
      return new Response(typeof data === 'string' ? data : JSON.stringify(data))
    })
    const result = await search('夜曲', key, 1, new AbortController().signal)
    expect(result).toHaveLength(1)
    expect(result[0].title).toBe('夜曲')
    expect(result[0].remote?.source).toBe(Object.keys(channels).indexOf(key))
  }
)
it('requests the selected QQ song page and preserves ranking, credits and release IDs', async () => {
  const query = '夜曲 & "Live"'
  const song = {
    mid: 'songMID',
    title: '夜曲 (Live)',
    singer: [{ name: '周杰伦', mid: 'artistMID' }],
    album: { name: '演唱会', mid: 'albumMID' },
    interval: 223
  }
  const list = [song, { ...song, mid: 'secondMID', title: '夜曲' }]
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ code: 0, req: { code: 0, data: { body: { song: { list } } } } }))
  vi.stubGlobal('fetch', fetcher)
  const results = await search(query, 'QQ', 2, new AbortController().signal)
  expect(fetcher).toHaveBeenCalledTimes(1)
  const [url, options] = fetcher.mock.calls[0]
  expect(url).toMatch(/^https:\/\/u\.y\.qq\.com\/cgi-bin\/musics\.fcg\?sign=zzc[a-z0-9]+$/)
  expect(options.method).toBe('POST')
  expect(JSON.parse(options.body).req).toMatchObject({
    method: 'DoSearchForQQMusicDesktop',
    param: { query, search_type: 0, page_num: 2, num_per_page: 30, highlight: 0 }
  })
  expect(results.map((t) => t.remote?.id)).toEqual(['songMID', 'secondMID'])
  expect(results[0]).toMatchObject({
    title: song.title,
    artist: '周杰伦',
    album: '演唱会',
    duration: 223,
    remote: { credits: [{ id: 'artistMID', name: '周杰伦' }], releaseId: 'albumMID' }
  })
})
it('keeps empty QQ song results separate from input suggestions', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ code: 0, req: { code: 0, data: { body: { song: { list: [] } } } } })
    )
  vi.stubGlobal('fetch', fetcher)
  await expect(search('无匹配', 'QQ', 1, new AbortController().signal)).resolves.toEqual([])
  expect(fetcher).toHaveBeenCalledTimes(1)
})
it.each([1, 2])('reports QQ limits on page %i without substituting suggestions', async (page) => {
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ code: 0, req: { code: 2001 } }))
  vi.stubGlobal('fetch', fetcher)
  const failure = vi.fn()
  await expect(search('夜曲', 'QQ', page, new AbortController().signal, failure)).rejects.toThrow()
  expect(failure).toHaveBeenCalledWith('QQ', 'limited')
  expect(fetcher).toHaveBeenCalledTimes(1)
})
it('fills missing NetEase covers once per page by song ID, even for duplicates and reordered details', async () => {
  const cdn = 'https://p1.music.126.net/'
  const songs = [
    { ...row, album: { picId: 123 } },
    { ...row, id: 13, al: { picUrl: '//p1.music.126.net/13.jpg?param=90y90' } },
    { ...row, id: 14, album: { picUrl: 'https://example.org/untrusted.jpg' } },
    { ...row, id: 15, album: { blurPicUrl: cdn + '15.jpg' } },
    { ...row, id: 16, coverUrl: cdn + '16.jpg' },
    row
  ]
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ result: { songs } }))
    .mockResolvedValueOnce(
      Response.json({
        songs: [
          { id: 14, al: { picUrl: cdn + '14.jpg' } },
          { id: 99, al: { picUrl: cdn + '99.jpg' } },
          { id: 12, album: { picUrl: cdn + '12.jpg' } }
        ]
      })
    )
  vi.stubGlobal('fetch', fetcher)
  const results = await search('夜曲', 'NC', 1, new AbortController().signal)
  expect(fetcher).toHaveBeenCalledTimes(2)
  const query = new URL(fetcher.mock.calls[1][0])
  expect(query.pathname).toBe('/api/v3/song/detail')
  expect(JSON.parse(query.searchParams.get('c')!)).toEqual([{ id: '12' }, { id: '14' }, { id: '15' }])
  expect(results.map((t) => t.remote?.albumThumbUrl)).toEqual(songs.map((t) => cdn + t.id + '.jpg'))
})
it('uses inline NetEase covers without requesting details and keeps songs on artwork failure', async () => {
  const picUrl = 'https://p1.music.126.net/album.jpg'
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ result: { songs: [{ ...row, album: { picUrl } }] } }))
    .mockResolvedValueOnce(Response.json(fixtures.NC))
    .mockRejectedValueOnce(new Error('offline'))
  vi.stubGlobal('fetch', fetcher)
  const signal = new AbortController().signal
  expect((await search('夜曲', 'NC', 1, signal))[0].remote?.albumThumbUrl).toBe(picUrl)
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect((await search('夜曲', 'NC', 1, signal))[0].title).toBe(row.title)
  expect(fetcher).toHaveBeenCalledTimes(3)
})
it('discards a superseded NetEase search during the cover request', async () => {
  const task = new AbortController()
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.includes('/song/detail')) task.abort(new Error('superseded'))
    return Response.json(fixtures.NC)
  })
  await expect(search('夜曲', 'NC', 1, task.signal)).rejects.toThrow('superseded')
})
it('keeps partial results and respects cancellation', async () => {
  vi.stubGlobal('fetch', async (url: string) =>
    url.includes('music.163.com') ? Response.json(fixtures.NC) : new Response(null, { status: 403 })
  )
  const errors: string[] = []
  const signal = new AbortController()
  expect(await search('a', 'ALL', 1, signal.signal, (k) => errors.push(k))).toHaveLength(1)
  expect(errors).toHaveLength(songChannels.length - 1)
  signal.abort()
  await expect(search('a', 'ALL', 1, signal.signal)).rejects.toThrow()
})
it('disallows trial media and untrusted redirect targets', async () => {
  const t = remoteTrack('NC', '1', '测试', '歌手')[0]
  const item = { freeTrialInfo: null, url: 'https://a.music.126.net/track', type: 'mp3', code: 200 }
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: [{ ...item, freeTrialInfo: { end: 10 } }] }))
    .mockResolvedValueOnce(Response.json({ data: [item] }))
    .mockResolvedValueOnce(Response.redirect('https://example.org/'))
  vi.stubGlobal('fetch', fetcher)
  for (let i = 0; i < 2; i++) await expect(stream(t, null, new AbortController().signal)).rejects.toThrow()
  expect(fetcher).toHaveBeenCalledTimes(3)
})

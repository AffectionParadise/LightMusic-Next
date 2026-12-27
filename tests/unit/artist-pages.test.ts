import { it, expect, vi, afterEach } from 'vitest'
import { artistInput, artistLink } from '../../src/shared/artist'
import { artistInfo } from '../../src/services/catalogue/artistInfo'
import { discover } from '../../src/services/catalogue/discover'
import { relatedTerm } from '../../src/shared/related'
import { NotAvailable, resolveMedia } from '../../src/services/media/mediaSources'
import { remoteTrack } from '../../src/services/media/remote'
import { playbackRestricted } from '../../src/shared/access'
const sig = () => AbortSignal.timeout(5000)
const page = (s: string, id = '123', p = 1) => discover('artistId', id, p, sig(), s)
afterEach(() => vi.unstubAllGlobals())
it.each(['NC', 'KG', 'QQ', 'KW', 'QI', 'ME', 'DB'])(
  'recognizes the canonical %s artist URL locally',
  (s) => {
    const id = s === 'QQ' ? '00ABC' : s === 'QI' ? 'A143' : '123'
    expect(artistInput(artistLink(s, id)!, 'KW')).toEqual({ source: s, id })
  }
)
it('rejects unrelated and untrusted artist routes without fetching them', async () => {
  const f = vi.fn()
  vi.stubGlobal('fetch', f)
  for (const u of [
    'https://music.163.com.evil.test/artist?id=12',
    'https://music.163.com/album?id=1',
    'https://x@y.qq.com/n/ryqq/singer/00abc',
    'https://y.qq.com:8080/n/ryqq/singer/00abc',
    'file:///singer/4',
    'https://www.kuwo.cn/singer_detail/1%2F2',
    'https://music.163.com/#//else.invalid/artist?id=1',
    '-7',
    '0'
  ]) {
    expect(artistInput(u, 'NC')).toBeUndefined()
  }
  const id = '7701927651729655843'
  expect(artistInput(id, 'QS')).toEqual({ source: 'QS', id })
  await expect(artistInfo('NC', '43&x=', sig())).rejects.toThrow('id')
  await expect(artistInfo('QQ', 'abc', AbortSignal.abort())).rejects.toThrow()
  expect(f).not.toHaveBeenCalled()
})
it('separates NetEase catalogue counts and profile totals and honors the last song page', async () => {
  const t = {
    id: 123,
    name: '回声',
    briefDesc: '<p>简介：风</p><script>bad()</script>',
    alias: ['Echo', 'Echo'],
    musicSize: 606,
    albumSize: 13,
    mvSize: 6,
    avatar: 'https://example.com/cover.jpg'
  }
  vi.stubGlobal('fetch', async (input: string) => {
    const u = new URL(input)
    if (u.pathname.includes('head/info')) return Response.json({ code: 200, data: { artist: t } })
    expect(u.searchParams.get('offset')).toBe('30')
    return Response.json({
      code: 200,
      more: false,
      total: 32,
      songs: [
        { id: 52, name: '冬日' },
        { id: 53, name: '微风' }
      ]
    })
  })
  const r = await artistInfo('NC', '123', sig())
  expect(r).toMatchObject({
    item: { id: '123', source: 'NC', kind: 'artist', name: '回声' },
    tags: ['Echo'],
    description: '风',
    tracks: 606,
    albums: 13,
    videos: 6
  })
  expect(r.item.image).toBeUndefined()
  expect(await page('NC', '123', 2)).toMatchObject({ total: 32, more: false })
  await expect(artistInfo('NC', '124', sig())).rejects.toThrow('schema id')
})
it('KG accepts only the selected artist from the public directory after temporary metadata failure', async () => {
  let status = 502
  const f = vi.fn(async (input: string) => {
    const u = new URL(input)
    if (u.pathname.endsWith('/author') && !u.searchParams.has('keyword'))
      return new Response(null, { status })
    return Response.json({
      status: 1,
      data: {
        singerid: 123,
        singername: '同名',
        songcount: 30,
        albumcount: 5,
        mvcount: 7,
        intro: '作品简介'
      }
    })
  })
  vi.stubGlobal('fetch', f)
  const r = await artistInfo('KG', '123', sig())
  expect(f.mock.calls[1][0]).toBe('https://mobiles.kugou.com/api/v3/singer/info?singerid=123')
  expect(r).toMatchObject({
    description: '作品简介',
    videos: 7,
    tracks: 30,
    albums: 5,
    item: { id: '123', name: '同名' }
  })
  await expect(artistInfo('KG', '122', sig())).rejects.toThrow()
  status = 403
  await expect(artistInfo('KG', '123', sig())).rejects.toThrow()
  expect(f).toHaveBeenCalledTimes(5)
})
it('KG related artists exclude the current ID and carry independent names, covers and links', async () => {
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    expect(JSON.parse(String(init.body)).data).toEqual([{ author_id: '123' }])
    return Response.json({
      status: 1,
      data: [
        [
          { author_id: 123, author_name: '本人' },
          { author_id: 112, author_name: '海边', sizable_avatar: 'https://a.kgimg.com/{size}/a.jpg' },
          { author_id: 112, author_name: '重复' }
        ]
      ]
    })
  })
  const r = await discover('related', 'artist.123', 1, sig(), 'KG')
  expect(r.items).toHaveLength(1)
  expect(r.items[0]).toMatchObject({
    kind: 'artist',
    id: '112',
    name: '海边',
    image: 'https://a.kgimg.com/400/a.jpg'
  })
  expect(relatedTerm(r.items[0])).toBe('artist.112')
})
it('KG preserves duet credits and stops at a refused tracker without starting a global cooldown', async () => {
  const hash = 'c'.repeat(32)
  const item = {
    album_audio_id: 555,
    filename: '丙 - 山与海',
    authors: [
      { author_id: 11, author_name: '乙' },
      { author_id: 12, author_name: '丙' }
    ],
    privilege: 10,
    hash,
    duration: 180
  }
  const f = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ status: 1, data: { info: [item], total: 1 } }))
    .mockResolvedValueOnce(Response.json({ status: 2, priv_status: 0, fail_process: [1, 2] }))
    .mockResolvedValueOnce(
      Response.json({ status: 1, priv_status: 1, url: ['https://cdn.kugou.com/test.mp3'] })
    )
  vi.stubGlobal('fetch', f)
  const s = await page('KG')
  expect(s.songs[0]).toMatchObject({
    title: '山与海',
    artist: '乙 / 丙',
    remote: {
      credits: [
        { id: '11', name: '乙' },
        { id: '12', name: '丙' }
      ]
    }
  })
  expect(s.songs[0].remote).not.toHaveProperty('privilege')
  await expect(resolveMedia(s.songs[0], sig(), 128000, 'play')).rejects.toBeInstanceOf(NotAvailable)
  const [next] = remoteTrack('KG', 'f'.repeat(32), '另一个作品', '歌手')
  await expect(resolveMedia(next, sig(), 128000, 'play')).resolves.toBe('https://cdn.kugou.com/test.mp3')
  expect(f).toHaveBeenCalledTimes(3)
})
it('uses the KG artist video directory with the catalogue client and honors its total', async () => {
  const hash = 'b'.repeat(32)
  vi.stubGlobal('fetch', async (input: string) => {
    const u = new URL(input)
    expect(u.origin + u.pathname).toBe('https://openapicdn.kugou.com/kmr/v1/author/videos')
    expect(Object.fromEntries(u.searchParams)).toMatchObject({
      author_id: '123',
      page: '2',
      pagesize: '30',
      userid: '0'
    })
    expect(u.searchParams.has('signature')).toBe(true)
    return Response.json({
      status: 1,
      total: 31,
      data: [{ mkv_sd_hash: hash, video_name: '回声', timelength: 214000 }]
    })
  })
  const r = await discover('artistVideosId', '123', 2, sig(), 'KG')
  expect(r).toMatchObject({ total: 31, more: false, songs: [{ video: true, remote: { id: hash } }] })
})
it('MG follows the page flag on short album pages without requesting remote continuation URLs', async () => {
  const f = vi.fn(async (input: string) => {
    const u = new URL(input)
    expect(u.hostname).toBe('app.c.nf.migu.cn')
    const n = u.searchParams.get('pageNo')
    const header = n === '1' ? { nextPageUrl: 'https://example.invalid/somewhere' } : {}
    return Response.json({ code: '000000', data: { header, contents: [{ resId: n, txt: '专辑' }] } })
  })
  vi.stubGlobal('fetch', f)
  for (const n of [1, 2]) {
    const r = await discover('artistAlbumsId', '123', n, sig(), 'MG')
    expect(r).toMatchObject({ more: n === 1, items: [{ id: String(n) }] })
  }
  expect(f).toHaveBeenCalledTimes(2)
})
it.each(['artistAlbumsId', 'artistVideosId'] as const)(
  'KW %s uses the dedicated page and retains guest credits',
  async (kind) => {
    const albums = kind === 'artistAlbumsId'
    const entry = {
      artistid: 450,
      artist: '甲&乙',
      id: 78,
      albumid: 67,
      name: '合唱',
      album: '合作专辑',
      duration: 216
    }
    let pn = 2
    vi.stubGlobal('fetch', async (input: string) => {
      const url = new URL(input)
      expect(url.pathname).toBe('/api/www/artist/' + (albums ? 'artistAlbum' : 'artistMv'))
      expect(Object.fromEntries(url.searchParams)).toMatchObject({ artistid: '123', pn: '2', rn: '30' })
      return Response.json({
        code: 200,
        data: {
          total: 32,
          pn,
          albumList: [entry, { ...entry, albumid: 68 }],
          mvlist: [{ ...entry, artist: '甲\\\\u0026乙' }, { ...entry, id: 79, online: '0' }]
        }
      })
    })
    const get = () => discover(kind, '123', 2, sig(), 'KW')
    const r = await get()
    expect(r).toMatchObject({ more: false, total: 32 })
    if (albums) expect(r.items.map((t) => t.id)).toEqual(['67', '68'])
    else expect(r.songs).toMatchObject([{
      source: 'KW', video: true, artist: '甲、乙',
      remote: { id: '78', credits: [{ id: '450', name: '甲' }, { id: '', name: '乙' }] }
    }])
    pn = 1
    await expect(get()).rejects.toThrow('schema page')
  }
)
it('Kuwo lists artist works by ID, keeps duets without payment flags and refuses stale page numbers', async () => {
  const item = {
    artist: '甲&乙',
    artistid: '9',
    allartistid: '9&123',
    musicrid: 'MUSIC_9',
    name: '合唱',
    duration: 203,
    payInfo: { play: '1111', download: 1 }
  }
  vi.stubGlobal('fetch', async (input: string) => {
    const u = new URL(input)
    expect(u.searchParams.get('stype')).toBe('artist2music')
    expect(u.searchParams.get('artistid')).toBe('123')
    return Response.json({ pn: 1, total: 32, musiclist: [item, { ...item, allartistid: '9&789' }] })
  })
  const r = await page('KW', '123', 2)
  expect(r).toMatchObject({ total: 32, more: false })
  expect(r.songs).toHaveLength(1)
  expect(r.songs[0].remote).toMatchObject({
    id: '9',
    credits: [
      { name: '甲', id: '9' },
      { name: '乙', id: '123' }
    ]
  })
  expect(playbackRestricted(r.songs[0])).toBe(false)
  expect(r.songs[0].remote).not.toHaveProperty('payDown')
  await expect(page('KW')).rejects.toThrow('schema page')
})
it('validates Migu identity from the profile action and extracts per-type counters', async () => {
  const t = { action: 'mgmusic://singer-detail-self-revealing-wall?id=123', txt: '小雨', txt4: '421' }
  vi.stubGlobal('fetch', async () =>
    Response.json({
      code: '000000',
      data: {
        contents: [
          { contents: [t] },
          {
            contents: [
              { action: 'song', txt2: '200' },
              { action: 'album', txt2: '6' }
            ]
          }
        ]
      }
    })
  )
  expect(await artistInfo('MG', '123', sig())).toMatchObject({
    tracks: 200,
    albums: 6,
    item: { name: '小雨' }
  })
  await expect(artistInfo('MG', '124', sig())).rejects.toThrow('schema id')
})
it('keeps voice actor drama pagination separate from a music track count', async () => {
  const cv = { id: 123, name: '配音员', group: '剧团' }
  vi.stubGlobal('fetch', async () =>
    Response.json({
      success: true,
      info: {
        cv,
        dramas: {
          Datas: [{ drama: { id: 91, name: '广播剧' } }],
          pagination: { p: 2, count: 31, has_more: false }
        }
      }
    })
  )
  const d = await artistInfo('ME', '123', sig())
  expect(d.dramas).toBe(31)
  expect(d.tracks).toBeUndefined()
  expect(await page('ME', '123', 2)).toMatchObject({
    items: [{ kind: 'radio', id: '91', name: '广播剧' }],
    total: 31,
    more: false
  })
})
it.each([
  [
    'QQ',
    'A123',
    {
      code: 0,
      req: {
        code: 0,
        data: {
          singer_list: [{ basic_info: { name: '歌手', singer_mid: 'A123' }, ex_info: { desc: '说明' } }]
        }
      }
    }
  ],
  ['QI', 'A123', { errno: 22000, data: { artistCode: 'A123', name: '歌手', introduce: '说明' } }],
  [
    'QS',
    '7701927651729655843',
    { artist_info: { id: '7701927651729655843', name: '歌手', artist_profile: { intro: '说明' } } }
  ],
  ['KW', '123', { name: '歌手', id: '123', info: '说明' }]
] as const)('reads the exact %s artist and rejects mismatched IDs', async (source, id, data) => {
  vi.stubGlobal('fetch', async () => Response.json(data))
  expect(await artistInfo(source, id, sig())).toMatchObject({
    item: { id, source, name: '歌手' },
    description: '说明'
  })
  await expect(artistInfo(source, '998', sig())).rejects.toThrow('schema id')
})

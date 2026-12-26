import { afterEach, expect, it, vi } from 'vitest'
import { forumListings } from '../../src/services/catalogue/forumCatalogue'
import { search as searchYY } from '../../src/services/sources/yy/search'
import { decode as decodeFS } from '../../src/services/sources/fs/search'
import { artworkCandidates, largeCover, picture, tileCover } from '../../src/shared/picture'
import { artwork, directoryHits } from '../../src/services/search/sourceSearch'
import { miguTrack } from '../../src/services/sources/mg/browse'
import { decode as ncSongs, enrich } from '../../src/services/sources/nc/search'
import { browse as soda } from '../../src/services/sources/qs/browse'
import { metadata, qqPlaylistCover, tiles } from '../../src/services/catalogue/catalogue'
import { remoteTrack } from '../../src/services/media/remote'
import { sodaCover } from '../../src/services/catalogue/sodaCover'

afterEach(() => vi.unstubAllGlobals())

it('promotes registered songs and directory art without corrupting gallery, local or avatar handles', () => {
  for (const key of ['NC-song', 'tile-QQ-album-9', 'tile-playlist-2', 'local-a']) {
    const url = 'light://art/' + key
    expect(tileCover(url)).toBe(url + '?tile')
    expect(largeCover(tileCover(url))).toBe(url + '?large')
    expect(tileCover(largeCover(url))).toBe(url + '?large')
  }
  for (const key of ['light://cover/one.jpg', 'https://img1.kuwo.cn/a.jpg', 'light://art/KG-a?token=2']) {
    expect(largeCover(key)).toBe(key)
    expect(tileCover(key)).toBe(key)
  }
  expect(tileCover('light://art/tile-QQ-user-1')).toBe('light://art/tile-QQ-user-1')
  expect(tileCover('light://art/avatar-a')).toBe('light://art/avatar-a')
  expect(largeCover(undefined)).toBeUndefined()
})

it.each([
  ['https://p1.music.126.net/album.jpg?param=', '320y320', '500y500', '1200y1200', ''],
  ['https://y.gtimg.cn/music/photo_new/T002R', '180x180', '500x500', '1200x1200', 'M000a_1.jpg'],
  ['https://imge.kugou.com/soft/collection/', '150', '500', '1200', '/20200302/file150.jpg'],
  ['https://imge.kugou.com/stdmusic/', '400', '500', '1200', '/20240301/a.jpg'],
  ['https://imge.kugou.com/mcommon/', '400', '500', '1200', '/file.png'],
  ['https://singerimg.kugou.com/uploadpic/softhead/', '240', '500', '800', '/a.jpg'],
  ['https://qpic.y.qq.com/music_cover/300id/', '300', '600', '1000', ''],
  ['https://img1.kuwo.cn/star/userpl2015/81/23/1_240_', '240', '500', '700', '.jpg'],
  [
    'https://p3-luna.douyinpic.com/img/a~tplv-b829550vbb-resize:',
    '160:160',
    '500:500',
    '1200:1200',
    '.jpg'
  ],
  ['https://p3-luna.douyinpic.com/img/a~tplv-1v05vqsscw-qishui:0:', '360', '500', '1200', '.image']
])(
  'uses the measured renditions for %s, retaining the original last',
  (prefix, row, card, full, suffix) => {
    const url = prefix + row + suffix
    const medium = prefix + card + suffix
    expect(artworkCandidates(url, false)).toEqual([url])
    expect(artworkCandidates(url, 'tile')).toEqual([medium, url])
    expect(artworkCandidates(url, true)).toEqual([prefix + full + suffix, medium, url])
  }
)

it('retains original YY posters without assuming a resize template', async () => {
  const headImg = 'https://cdn.yinyuetai.com/posters/music.jpg'
  const data = [
    { id: '21', title: 'Poster', headImg },
    { id: '22', title: 'No poster' }
  ]
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ data })))
  const tracks = await searchYY('artist', 1, new AbortController().signal)
  expect(tracks.map((t) => t.remote?.albumThumbUrl)).toEqual([headImg, undefined])
  expect(artworkCandidates(headImg, true)).toEqual([headImg])
})

it('distinguishes actual forum artwork from forum and user icons', () => {
  const cdn = 'https://pic.hifiti.net/upload/albumcover/2026-01-01/1.webp'
  const hf = forumListings(
    'HF',
    '<li><img class="abc-album-cover" data-src="' + cdn + '"><a href="/music/12">Song</a></li>'
  )
  expect(hf[0].remote?.albumThumbUrl).toBe(cdn)
  const gg = forumListings(
    'GG',
    '<li class="thread"><img class="avatar-1" src="upload/forum/1.png"><a href="/thread-12.htm">Artist - Song</a></li>'
  )
  expect(gg[0].remote?.albumThumbUrl).toBeUndefined()
})

it('keeps 5sing coverless songs available and uses real photographic covers when supplied', () => {
  const sample = { type: 'fc', songName: 'Sample' }
  const pictureUrl = 'https://wsingbssdl.kugou.com/one.jpg'
  const tracks = decodeFS({
    list: [
      { ...sample, songId: 12 },
      { ...sample, songId: 13, pictureUrl }
    ]
  })
  expect(tracks.map((t) => t.remote?.albumThumbUrl)).toEqual([undefined, pictureUrl])
})

it('preserves posters and album covers carried in directory search hits', () => {
  const poster = 'https://vd3.bdstatic.com/image/a.jpg'
  const thumb = poster + '@s_2,w_454,h_256,q_100'
  const hit = directoryHits('HK', [{ vid: '7', title: 'video', poster: thumb }], true)[0]
  expect(hit.remote?.albumThumbUrl).toBe(thumb)
  expect(artworkCandidates(thumb, true)).toEqual([poster, poster + '@s_2,w_960,h_540,q_100', thumb])
  const path = 'https://c-ssl.dtstatic.com/blog/2.jpg'
  expect(
    directoryHits('DT', [{ id: '2', name: 'poster', covers: [{ path }] }], false)[0].remote?.albumThumbUrl
  ).toBe(path)
})

it('handles a format suffix, uncropped originals and mixed aspect ratios', () => {
  const xm = 'https://imagev2.xmcdn.com/group/a.jpg'
  const small = xm + '!op_type=3&columns=290&rows=290&magick=png'
  const card = xm + '!op_type=3&columns=500&rows=500'
  expect(artworkCandidates(small, 'tile')).toEqual([card, xm, small])
  expect(artworkCandidates(small, true)).toEqual([xm, card, small])
  const mv = artwork('https://p1.music.126.net/video.jpg', true)!
  expect(artworkCandidates(mv, true)).toEqual([mv.replace('640y360', '1280y720'), mv])
  for (const [url, full] of [
    [
      'https://img3.doubanio.com/view/photo/s_ratio_poster/public/p1.jpg',
      'https://img3.doubanio.com/view/photo/l/public/p1.jpg'
    ],
    ['https://i1.hdslb.com/bfs/a.jpg@160w_160h.webp', 'https://i1.hdslb.com/bfs/a.jpg'],
    ['https://static.maoercdn.com/coversmini/2/a.png', 'https://static.maoercdn.com/covers/2/a.png']
  ])
    expect(artworkCandidates(url, true)).toEqual([full, url])
})

it('does not resize signed, unsupported, unrelated or already large URLs', () => {
  for (const url of [
    'https://p1.music.126.net/a.jpg?param=320y320&sign=x',
    'https://img.kugou.com/stdmusic/300/id.jpg?signature=abc',
    'https://imge.kugou.com.example.org/stdmusic/300/id.jpg',
    'https://imge.kugou.com/stdmusic/1500/a.jpg',
    'https://imge.kugou.com/playlist/400/150.jpg',
    'https://y.gtimg.cn/music/photo_new/T003R300x300M000c.jpg',
    'https://p3-luna.douyinpic.com/img/a~tplv-b829550vbb-resize:160:200.jpg',
    'https://img3.doubanio.com/icon/u123.jpg'
  ]) {
    expect(artworkCandidates(url, true)).toEqual([url])
    expect(artworkCandidates(url, 'tile')).toEqual([url])
  }
  expect(picture('https://pic.hifiti.net/upload/albumcover/2026-01-01/1.webp')).toBeDefined()
  expect(picture('https://archive.biliimg.com/bfs/archive/cover.jpg')).toBe(
    'https://archive.biliimg.com/bfs/archive/cover.jpg'
  )
  expect(picture('https://archive.biliimg.com/other/cover.jpg')).toBeUndefined()
  expect(picture('https://archive.biliimg.com.example.org/bfs/archive/cover.jpg')).toBeUndefined()
  expect(picture('https://pic.hifiti.net/upload/avatar/1.webp')).toBeUndefined()
  expect(picture('https://cdn.chatcyf.com/static/2020/file.jpg')).toBeDefined()
  expect(picture('https://cdn.chatcyf.com/audio/file.jpg')).toBeUndefined()
  expect(picture('https://cdn.chatcyf.com/static/2020/file.html')).toBeUndefined()
  expect(picture('https://wsing.bssdl.kugou.com/123.jpg')).toBe('https://wsingbssdl.kugou.com/123.jpg')
})

it('prefers valid larger fields, including relative Migu and MissEvan artwork', () => {
  const fields = {
    songName: 'sample',
    copyrightId: '100',
    img2: '/data/oss/400.jpg',
    img3: '/data/oss/800.jpg'
  }
  const mg = (row: Record<string, unknown>) => miguTrack(row)[0].remote?.albumThumbUrl
  expect(mg(fields)).toBe('https://d.musicapp.migu.cn/data/oss/800.jpg')
  expect(mg({ ...fields, img3: 'https://example.com/800.jpg' })).toBe(
    'https://d.musicapp.migu.cn/data/oss/400.jpg'
  )
  expect(
    mg({ ...fields, img3: '', albumImgs: [{ img: fields.img2 }, { img: fields.img3, imgSizeType: '03' }] })
  ).toBe('https://d.musicapp.migu.cn/data/oss/800.jpg')
  const qq = 'https://y.gtimg.cn/a.jpg'
  expect(qqPlaylistCover({ cover_url_big: qq, cover_url_medium: qq + '2' })).toBe(qq)
  expect(qqPlaylistCover({ cover_url_big: 'invalid', cover_url_medium: qq })).toBe(qq)
  expect(sodaCover({ cover_thumb: qq, cover_large: qq + '2' })).toBe(qq + '2')
  const song = metadata(remoteTrack('ME', '1', 'sound', 'artist'), '/coversmini/2.jpg')
  const page = tiles('ME', 'radio', [{ id: 2 }], () => ['2', 'test', '', 'coversmini/2.jpg'])
  expect(song[0].remote?.albumThumbUrl).toBe('https://static.missevan.com/coversmini/2.jpg')
  expect(page.items[0].image).toBe(song[0].remote?.albumThumbUrl)
})

it('replaces a blurred NetEase image only when detail supplies the matching song', async () => {
  const base = 'https://p1.music.126.net/'
  const songs = ncSongs({
    result: { songs: [8, 9].map((id) => ({ id, name: 'record', al: { blurPicUrl: base + 'blur.jpg' } })) }
  })
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json({ songs: [{ id: 9, al: { picUrl: base + 'full.jpg' } }] }))
  )
  await enrich(songs, new AbortController().signal)
  expect(songs.map((song) => song.remote?.albumThumbUrl)).toEqual([base + 'blur.jpg', base + 'full.jpg'])
})

it('repairs only the correct missing Soda album, without replacing existing artwork', async () => {
  const url = 'https://p3-luna.douyinpic.com/img/a.jpg'
  const request = vi.fn(async (address: string) => {
    if (String(address).includes('/pc/albums/'))
      return Response.json({ album_info: { id: '1', url_cover: url } })
    return Response.json({
      result_groups: [
        {
          data: ['1', '2', '3'].map((id) => ({
            entity: { album: { id, name: id, cover: id === '3' ? url + '3' : '' } }
          }))
        }
      ]
    })
  })
  vi.stubGlobal('fetch', request)
  const page = await soda({
    kind: 'album',
    source: 'QS',
    term: 'test',
    page: 1,
    signal: new AbortController().signal
  })
  expect(page.items.map((t) => t.image)).toEqual([url, undefined, url + '3'])
  expect(request).toHaveBeenCalledTimes(3)
})

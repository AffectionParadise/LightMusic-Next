import { afterEach, expect, it, vi } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import { detailTitle } from '../../src/shared/profiles'

const read = (id: string, page = 1, kind: 'radioId' | 'artistId' | 'radioPostersId' = 'radioId') =>
  discover(kind, id, page, new AbortController().signal, 'DB')
const artist = (id: string) => read(id, 1, 'artistId')
const image = 'https://img3.doubanio.com/view/photo/m/public/p51.jpg'
const film = 'https://movie.douban.com/subject/23/'
const card = (url: string) =>
  '<meta property="og:title" content="测试"><meta property="og:type" content="book">' +
  '<meta property="og:url" content="' +
  url +
  '"><meta property="og:image" content="' +
  image +
  '">'
const moved = (location: string) => new Response(null, { status: 302, headers: { location } })
const migration = 'https://www.douban.com/personage/88/creations?start=0'
const profile = 'https://m.douban.com/personage/88/'
const summary = { id: '23', title: '测试 Test (2026)', url: film, directors: ['导演'] }

function fixture(answer: (url: URL) => Response | string) {
  const request = vi.fn(async (raw: string) => {
    const result = answer(new URL(raw))
    return typeof result === 'string' ? new Response(result) : result
  })
  vi.stubGlobal('fetch', request)
  return request
}
afterEach(() => vi.unstubAllGlobals())

it('图书只显示本条目的书封，后续页与电影海报页不会误请求电影目录', async () => {
  const request = fixture(() => card('https://book.douban.com/subject/12/'))
  expect(await read('book_12')).toMatchObject({
    album: { item: { id: 'book_12', image, name: '测试' } },
    photos: [{ src: image }],
    more: false
  })
  expect((await read('book_12', 2)).photos).toEqual([])
  await expect(read('book_12', 1, 'radioPostersId')).rejects.toThrow('id')
  expect(request).toHaveBeenCalledTimes(1)
  await expect(read('book_13')).rejects.toThrow('schema')
})

it('游戏截图依实际页长翻页，忽略用户头像、重复项、其他游戏和站外图片', async () => {
  const url = 'https://www.douban.com/game/14/'
  const thumb = image.replace('/m/', '/thumb/')
  const photo = (game: string, src: string) =>
    '<li><a href="' + game + 'photo/51/"><img src="' + src + '"></a></li>'
  const request = fixture(
    () =>
      '<div class="side-nav"><a href="' +
      url +
      '">&gt; 返回 游戏</a></div>' +
      '<div class="photitle"><div class="tabs"><a class="on" href="?type=1">截图 (25)</a></div></div>' +
      '<div class="pholist"><ul>' +
      photo(url.replace('14', '15'), thumb) +
      photo(url, 'https://img1.example.org/p51.jpg') +
      photo(url, thumb) +
      photo(url, thumb) +
      '</ul></div><img src="https://img1.doubanio.com/icon/u42.jpg">'
  )
  expect(await read('game_14', 2)).toMatchObject({
    album: { item: { id: 'game_14', name: '游戏' } },
    photos: [{ src: image.replace('/m/', '/l/') }],
    more: false,
    total: 25
  })
  expect(request.mock.calls[0][0]).toBe(url + 'photos/?type=1&start=24&sortby=like')
  await expect(read('game_16')).rejects.toThrow('schema')
})

it('剧照受限时仅补充同一电影的资料和封面，绝不把海报列为剧照', async () => {
  const request = fixture((url) => {
    if (url.pathname.endsWith('/photos')) return moved('https://sec.douban.com/c')
    if (url.pathname.endsWith('subject_abstract')) return Response.json({ r: 0, subject: summary })
    return Response.json([
      { type: 'movie', id: '24', url: film, img: image + 'x' },
      { type: 'movie', id: '23', url: film + '?suggest=test', img: image }
    ])
  })
  expect(await read('23')).toMatchObject({
    photos: [],
    more: false,
    album: { partial: true, item: { id: '23', image, by: '导演' } }
  })
  expect(request).toHaveBeenCalledTimes(5)
  expect(request.mock.calls[2][0]).toBe('https://m.douban.com/rexxar/api/v2/movie/23/photos?start=0&count=30')
  expect(request.mock.calls.some(([url]) => new URL(url).searchParams.get('q') === '测试')).toBe(true)
  await expect(read('24')).rejects.toThrow('schema')
  await expect(read('23', 2)).rejects.toThrow('restricted')
  expect(request).toHaveBeenCalledTimes(9)
  expect(request.mock.calls[8][0]).toBe('https://m.douban.com/rexxar/api/v2/movie/23/photos?start=30&count=30')
})

it('电影预览只显示同一条目的剧照，不混入封面、视频或其他图片', async () => {
  let owner = '23'
  fixture(url => {
    if (url.pathname.endsWith('/photos')) return new Response('安全验证')
    if (url.pathname.endsWith('subject_abstract')) return Response.json({ r: 0, subject: summary })
    if (url.pathname.endsWith('subject_suggest')) return Response.json([{ type: 'movie', id: '23', url: film, img: image }])
    const pic = (key: number, role = 'pic') =>
      '<li class="' + role + '"><a href="/photos/photo/' + key + '?type=S&pos=1"><img data-src="' +
      image.replace('/m/', '/s/') + '"></a></li>'
    return card('https://m.douban.com/movie/subject/' + owner + '/') +
      '<div class="subject-pics"><ul class="photo-list">' + pic(51, 'video') + pic(52) + pic(51) + pic(51) + '</ul></div>'
  })
  expect(await read('23')).toMatchObject({
    album: { partial: true }, photos: [{ src: image.replace('/m/', '/l/') }], more: false
  })
  expect((await read('23', 1, 'radioPostersId')).photos).toEqual([{ src: image, title: summary.title }])
  owner = '42'
  expect((await read('23')).photos).toEqual([])
})

it('电影剧照已公开时只读原目录，不拉取其他元数据', async () => {
  const request = fixture(
    () =>
      '<span class="count">共31张</span>' +
      '<ul class="poster-col3"><li class="cover"><img src="' +
      image +
      '"></li></ul>'
  )
  expect(await read('23')).toMatchObject({
    photos: [{ src: image.replace('/m/', '/l/') }],
    total: 31,
    more: true
  })
  expect(request).toHaveBeenCalledTimes(1)
})

it('电影不存在与限流分开处理，取消后不会再拉取摘要', async () => {
  const request = fixture((url) =>
    url.pathname.endsWith('subject_abstract') ? Response.json({ r: 'error' }) : '安全验证'
  )
  await expect(read('23')).rejects.toThrow('catalogue missing')
  request.mockResolvedValueOnce(new Response('', { status: 429 }))
  await expect(read('23')).rejects.toThrow('HTTP 429')
  const controller = new AbortController()
  request.mockImplementationOnce(async () => {
    controller.abort()
    return new Response('安全验证')
  })
  await expect(discover('radioId', '23', 1, controller.signal, 'DB')).rejects.toMatchObject({
    name: 'AbortError'
  })
  expect(request).toHaveBeenCalledTimes(4)
})

it('图书、游戏及新旧影人地址返回 404 时提示编号不存在', async () => {
  const request = fixture(() => new Response(null, { status: 404 }))
  for (const id of ['book_12', 'game_12']) await expect(read(id)).rejects.toThrow('catalogue missing')
  for (const id of ['12', 'personage_12']) await expect(artist(id)).rejects.toThrow('catalogue missing')
  expect(request).toHaveBeenCalledTimes(4)
})

const collaboration = (owner: string) =>
  '<aside class="aside"><p class="pl2"><a href="https://movie.douban.com/celebrity/' +
  owner +
  '/">去 影人 影人页</a></p></aside><div class="partners item"><div class="info"><ul>' +
  '<li>合作作品(2)：<a href="' +
  film +
  '">作品</a><a href="' +
  film +
  '">作品</a>' +
  '<a href="https://example.org/subject/42/">伪造</a></li>' +
  '<li>其他推荐<a href="https://movie.douban.com/subject/7/">无关</a></li></ul></div></div>'

it('旧影人编号仅关联经过迁移确认的新人物和同一影人的合作片目', async () => {
  const request = fixture((url) => {
    if (url.pathname.endsWith('movies')) return moved(migration)
    if (url.href === profile) return card(profile)
    return collaboration('12')
  })
  expect(await artist('12')).toMatchObject({
    album: { partial: true, item: { id: '12', image } },
    items: [{ id: '23', kind: 'radio', name: '作品' }],
    more: false
  })
  expect((await artist('13')).items).toEqual([])
  expect(request.mock.calls.some(([url]) => url === migration)).toBe(false)
  expect(await artist('personage_88')).toMatchObject({
    album: { item: { id: 'personage_88', image }, partial: true },
    items: []
  })
  await expect(artist('personage_0')).rejects.toThrow('id')
})

it('拒绝其他主机、伪造迁移、人物错配与验证页，保留旧版片目解析', async () => {
  const request = fixture(() => moved(migration.replace('.com/', '.com.example.org/')))
  await expect(artist('12')).rejects.toThrow('restricted')
  request.mockResolvedValueOnce(moved('https://sec.douban.com/c'))
  await expect(artist('12')).rejects.toThrow('restricted')
  request.mockResolvedValueOnce(new Response('安全验证'))
  request.mockResolvedValueOnce(new Response(card(profile)))
  await expect(artist('personage_87')).rejects.toThrow('schema')
  expect(request).toHaveBeenCalledTimes(4)
  expect(request.mock.calls[2][0]).toBe('https://m.douban.com/rexxar/api/v2/elessar/subject/87')
  expect(request.mock.calls[3][0]).toBe('https://m.douban.com/personage/87/')
  request.mockResolvedValueOnce(
    new Response(
      '<div class="grid_view"><ul><li><dl><h6><a href="/subject/23/">影片</a></h6></dl></li></ul></div>'
    )
  )
  expect((await artist('12')).items).toMatchObject([{ id: '23', name: '影片' }])
})

const person = {
  id: '88', title: '影人', type: 'subject', subtype: 'person',
  url: 'https://www.douban.com/personage/88', cover_img: { url: image },
  modules: [{
    type: 'work_collections',
    payload: { id: '321', collections: [{ title: '图书', total: 1 }, { title: '影视', total: 11 }] }
  }]
}
const work = (id: number) => ({
  roles: ['导演'],
  subject: {
    type: 'subject', subtype: 'movie', id: String(id), title: '片' + id,
    url: 'https://movie.douban.com/subject/' + id + '/', cover: { large: { url: image } }
  }
})

it('新旧影人地址按人物目录定位影视作品集，使用返回的页长和总数，空的第零页不算末页', async () => {
  let blocked = false
  const request = fixture(url => {
    if (url.pathname.endsWith('/movies')) return moved(migration)
    if (url.pathname.endsWith('/subject/88')) return Response.json(person)
    if (blocked) return Response.json({ total: 0, count: 0, start: 0, works: [] })
    return Response.json({
      total: 11, count: 10, start: Number(url.searchParams.get('start')),
      works: url.searchParams.get('start') === '0' ? Array.from({ length: 10 }, (_, i) => work(i+1)) : [work(11)]
    })
  })
  for (const id of ['12', 'personage_88']) {
    const first = await artist(id)
    expect(first).toMatchObject({ total: 11, more: true, album: { item: { id, name: '影人', image } } })
    expect(first.album?.partial).toBeFalsy()
    expect(first.items).toHaveLength(10)
    expect(await read(id, 2, 'artistId')).toMatchObject({
      total: 11, items: [{ source: 'DB', kind: 'radio', id: '11', name: '片11', by: '导演', image }], more: false
    })
  }
  const pages = request.mock.calls.map(([value]) => new URL(value)).filter(url => url.pathname.endsWith('/works'))
  expect(pages.map(url => url.searchParams.get('start'))).toEqual(['0', '10', '0', '10'])
  for (const url of pages) {
    expect(url.pathname).toBe('/rexxar/api/v2/elessar/work_collections/321/works')
    expect(url.searchParams.get('collection_title')).toBe('影视')
    expect(url.searchParams.get('count')).toBe('10')
  }
  blocked = true
  await expect(read('personage_88', 2, 'artistId')).rejects.toThrow('restricted')
})

it('人物、影视条目及分页身份不匹配时回退公开人物资料，限流与取消时不追加请求', async () => {
  const films = Array.from({ length: 10 }, (_, i) => work(i+1))
  const incorrect = { ...films[0], subject: { ...films[0].subject, id: '45' } }
  const request = fixture(url => {
    if (url.href === profile) return card(profile)
    if (url.pathname.endsWith('/subject/88')) return Response.json(person)
    return Response.json({ total: 11, count: 10, start: 0, works: [incorrect, ...films.slice(1)] })
  })
  request.mockResolvedValueOnce(Response.json({ ...person, id: '89' }))
  expect(await artist('personage_88')).toMatchObject({ items: [], album: { partial: true } })
  expect(request).toHaveBeenCalledTimes(2)
  expect(await artist('personage_88')).toMatchObject({ items: [], album: { partial: true } })
  await expect(read('personage_88', 2, 'artistId')).rejects.toThrow('schema')
  request.mockResolvedValueOnce(new Response(null, { status: 429 }))
  await expect(artist('personage_88')).rejects.toThrow('HTTP 429')
  const controller = new AbortController()
  request.mockImplementationOnce(async () => {
    controller.abort()
    return Response.json(person)
  })
  await expect(discover('artistId', 'personage_88', 1, controller.signal, 'DB')).rejects.toMatchObject({
    name: 'AbortError'
  })
  expect(request).toHaveBeenCalledTimes(9)
})

const photo = (id: number) => ({
  id: String(id), type: 'photo', owner_uri: 'douban://douban.com/movie/23',
  url: 'https://movie.douban.com/photos/photo/' + id + '/',
  image: {
    large: { url: image.replace('p51', 'p' + id) + '?temporary=1' },
    small: { url: image.replace('p51', 'p' + id).replace('/m/', '/s/') }
  }
})

it('移动端图片页核对所属电影及照片，保留完整分页、无签名图片和独立海报入口', async () => {
  const request = fixture(url => {
    if (url.hostname === 'm.douban.com') {
      const start = Number(url.searchParams.get('start'))
      return Response.json({
        start, total: 31, count: 30,
        photos: start === 0 ? Array.from({ length: 30 }, (_, i) => photo(51+i)) : [photo(81)]
      })
    }
    if (url.pathname.endsWith('/photos')) return moved('https://sec.douban.com/c')
    if (url.pathname.endsWith('subject_abstract')) return Response.json({ r: 0, subject: summary })
    return Response.json([{ type: 'movie', id: '23', url: film, img: image }])
  })
  expect(detailTitle('radioId', 'DB', false)).toBe('图片')
  expect(detailTitle('radioId', 'DB', true)).toBe('Photos')
  expect(detailTitle('radioPostersId', 'DB', false)).toBe('海报')
  const first = await read('23')
  expect(first).toMatchObject({ total: 31, more: true, album: { partial: false, item: { id: '23', image } } })
  expect(first.photos).toHaveLength(30)
  expect(first.photos?.[0].src).toBe(image.replace('/m/', '/l/'))
  expect(await read('23', 2)).toMatchObject({
    total: 31, more: false, photos: [{ src: image.replace('/m/', '/l/').replace('p51', 'p81') }]
  })
  expect((await read('23', 1, 'radioPostersId')).photos).toEqual([{ src: image, title: summary.title }])
  const mobile = request.mock.calls.filter(([url]) => url.startsWith('https://m.douban.com/'))
  expect(mobile).toHaveLength(2)
})

it('拒绝错属电影、图片编号不符、仅有临时地址和重复的移动相册续页', async () => {
  let photos = [photo(51)]
  fixture(url => url.hostname === 'm.douban.com'
    ? Response.json({ start: 30, count: 30, total: 30 + photos.length, photos })
    : moved('https://sec.douban.com/c'))
  photos[0].owner_uri = 'douban://douban.com/movie/24'
  await expect(read('23', 2)).rejects.toThrow('schema')
  photos = [photo(51)]
  photos[0].image.small.url = photo(52).image.small.url
  await expect(read('23', 2)).rejects.toThrow('schema')
  photos[0].image.small.url = photos[0].image.large.url
  await expect(read('23', 2)).rejects.toThrow('schema')
  photos = [photo(51), photo(51)]
  await expect(read('23', 2)).rejects.toThrow('schema')
})

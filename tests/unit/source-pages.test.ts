import { it, expect, vi, afterEach } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import { querySource } from '../../src/services/providers'
import { sodaCover } from '../../src/services/catalogue/sodaCover'
import { currentEntity, profileTabs } from '../../src/shared/profiles'

const sig = () => new AbortController().signal
afterEach(() => vi.unstubAllGlobals())
function fixture(handler: (url: URL) => unknown) {
  const fetch = vi.fn(async (url: string) => {
    const value = handler(new URL(url))
    return typeof value === 'string'
      ? new Response(value)
      : value instanceof Response
        ? value
        : Response.json(value)
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}
it('QS splits its 200-entry alternate response, preserves exact IDs and flags, and accepts transient DNS failure only', async () => {
  const calls: URL[] = []
  const mock = fixture((u) => {
    if (u.hostname === 'api.qishui.com')
      throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } })
    calls.push(u)
    return {
      data: {
        list: Array.from({ length: 51 }, (_, i) => ({
          item_id: '89999999999999999' + i,
          title: '月光 ' + i,
          duration: 185,
          author_info: { name: '歌手', user_id: '123' },
          qishui_label_info: { only_vip_download: true },
          cover_url: 'https://p6-luna.douyinpic.com/cover.jpg'
        }))
      }
    }
  })
  const a = await querySource('QS', '月光', 1, sig()),
    b = await querySource('QS', '月光', 2, sig())
  expect(calls.map((u) => [u.searchParams.get('real_offset'), u.searchParams.get('limit')])).toEqual([
    ['0', '200']
  ])
  // 两页仍分别探测主来源，回退榜单只读取一次。
  expect(mock.mock.calls.map(([raw]) => new URL(String(raw)).hostname)).toEqual([
    'api.qishui.com', 'api-vehicle.volcengine.com', 'api.qishui.com'
  ])
  expect(a.length).toBe(30)
  expect(b.length).toBe(21)
  expect(b[0].remote).not.toHaveProperty('onlyVipDownload')
  expect(b[0]).toMatchObject({
    title: '月光 30',
    duration: 185,
    remote: {
      id: '8999999999999999930',
      credits: [{ name: '歌手', id: '123' }],
      albumThumbUrl: 'https://p6-luna.douyinpic.com/cover.jpg'
    }
  })
  mock.mockResolvedValueOnce(new Response('forbidden', { status: 403 }))
  await expect(querySource('QS', '月光', 1, sig())).rejects.toThrow('HTTP 403')
  expect(mock).toHaveBeenCalledTimes(4)
})
it('QS uses 20-entry primary pages and expands its album cover template only on supported hosts', async () => {
  let cursor = ''
  const image = {
    urls: ['https://p3-luna.douyinpic.com/'],
    template_prefix: 'tplv-img',
    uri: '/music/demo'
  }
  fixture((u) => {
    cursor = u.searchParams.get('cursor')!
    return {
      result_groups: [
        { data: [{ entity: { track: { id: '901', name: '星光', album: { url_cover: image } } } }] }
      ]
    }
  })
  const rows = await querySource('QS', '星光', 3, sig())
  expect(cursor).toBe('40')
  expect(rows[0].remote?.albumThumbUrl).toBe(
    'https://p3-luna.douyinpic.com/music/demo~tplv-img-resize:160:160.jpg'
  )
  expect(sodaCover({ cover: { ...image, urls: ['https://evil.example/'] } })).toBeUndefined()
})
it('GG paginates the one native search result set without repeating initial hits', async () => {
  fixture(() =>
    Array.from(
      { length: 50 },
      (_, i) => '<li class="thread"><a href="thread-' + (i + 1) + '.htm">歌手《曲目' + i + '》</a></li>'
    ).join('')
  )
  const a = await querySource('GG', '歌手', 1, sig()),
    b = await querySource('GG', '歌手', 2, sig())
  expect(a.length).toBe(30)
  expect(b.length).toBe(20)
  expect(b[0].remote?.id).toBe('31')
  expect(new Set([...a, ...b].map((t) => t.id)).size).toBe(50)
})
it.each([
  [
    'NC',
    {
      code: 200,
      followeds: [{ userId: 123, nickname: '听众' }],
      follow: [{ userId: 123, nickname: '听众' }]
    }
  ],
  ['ME', { success: true, info: { Datas: [{ id: 123, username: '听众' }] } }],
  ['BI', { code: 0, data: { list: [{ mid: 123, uname: '听众' }] } }],
  [
    'XM',
    {
      ret: 200,
      data: {
        fansPageInfo: [{ uid: 123, anchorNickName: '听众' }],
        followingsPageInfo: [{ uid: 123, anchorNickName: '听众' }]
      }
    }
  ],
  ['DT', { status: 1, data: { object_list: [{ id: 123, username: '听众' }] } }],
  [
    'FS',
    '<ul class="friend_list"><li><a href="/123/">听众</a><a href="https://evil.example/22/">其它</a></li></ul>'
  ]
] as const)('keeps %s followers and following within their own station', async (source, data) => {
  const urls = new Set()
  fixture((u) => {
    urls.add(u.href)
    return data
  })
  for (const kind of ['userFansId', 'userFollowsId'] as const) {
    expect(profileTabs(source, 'userId')).toContain(kind)
    const p = await discover(kind, '89', 1, sig(), source)
    expect(p.items).toMatchObject([{ source, kind: 'user', id: '123', name: '听众' }])
  }
  expect(urls.size).toBe(2)
})
it.each(['userFollowsId', 'userFansId'] as const)(
  'NC distinguishes private %s lists from invalid parameters and empty results',
  async (kind) => {
    const list = kind === 'userFansId' ? 'followeds' : 'follow'
    let response: Record<string, unknown> = { code: 400, message: '用户设置了隐私，无权限查看' }
    const fetch = fixture(() => response)
    const read = () => discover(kind, '89', 1, sig(), 'NC')
    await expect(read()).rejects.toThrow('restricted')
    response = { code: 400, msg: '因隐私设置无法查看该列表' }
    await expect(read()).rejects.toThrow('restricted')
    response = { code: 400, message: '隐私参数错误' }
    await expect(read()).rejects.toThrow('schema 400')
    response = { code: 400, message: { text: '无权限查看' } }
    await expect(read()).rejects.toThrow('schema 400')
    response = { code: 429, message: '无权限查看' }
    await expect(read()).rejects.toThrow('HTTP 429')
    response = { code: 200, [list]: [], more: false }
    await expect(read()).resolves.toMatchObject({ items: [], more: false })
    expect(fetch).toHaveBeenCalledTimes(6)
  }
)
it('NC keeps privacy text on unrelated endpoints out of connection error handling', async () => {
  fixture(() => ({ code: 400, message: '用户设置了隐私，无权限查看' }))
  await expect(discover('playlistSubscribersId', '89', 1, sig(), 'NC')).rejects.toThrow('schema 400')
})
it('NC partitions subscriber lists and maps artist fan user profiles', async () => {
  fixture((u) =>
    u.pathname.includes('djradio')
      ? {
          code: 200,
          subscribers: Array.from({ length: 31 }, (_, i) => ({ userId: 100 + i, nickname: '听众' }))
        }
      : { code: 200, data: [{ userProfile: { userId: 5, nickname: '歌迷' } }] }
  )
  const r = await discover('radioSubscribersId', '77', 2, sig(), 'NC')
  expect(r).toMatchObject({ items: [{ id: '130' }], more: false, total: 31 })
  expect((await discover('artistFansId', '88', 1, sig(), 'NC')).items[0].name).toBe('歌迷')
})
it.each(['artistFansId', 'radioSubscribersId'] as const)('NC %s distinguishes access limits, empty lists and malformed replies', async (kind) => {
  const list = kind === 'artistFansId' ? 'data' : 'subscribers'
  let response: Record<string, unknown> = { code: 405 }
  const fetch = fixture(() => response)
  const read = () => discover(kind, '88', 1, sig(), 'NC')
  await expect(read()).rejects.toThrow('restricted')
  response = { code: 429 }
  await expect(read()).rejects.toThrow('HTTP 429')
  response = { code: 604, [list]: null }
  await expect(read()).rejects.toThrow('schema 604')
  response = { code: 200, [list]: null }
  await expect(read()).rejects.toThrow('schema')
  response = { code: 200, [list]: [] }
  await expect(read()).resolves.toMatchObject({ items: [], more: false })
  expect(fetch).toHaveBeenCalledTimes(5)
})
it('exposes ME cast, QI albums and Douban collaborators as typed detail links', async () => {
  fixture((u) =>
    u.hostname.includes('missevan')
      ? { info: { cvs: [{ cv_info: { id: 31, name: '配音' }, role: '角色' }] } }
      : u.hostname.includes('91q')
        ? { errno: 22000, data: { result: [{ albumAssetCode: 'aa31', title: '唱片' }] } }
        : '<div class="partners item"><div class="info"><a href="/celebrity/43/">影人</a></div></div>'
  )
  expect((await discover('radioArtistsId', '50', 1, sig(), 'ME')).items[0]).toMatchObject({
    kind: 'artist',
    id: '31',
    by: '角色'
  })
  expect((await discover('artistAlbumsId', 'a9', 1, sig(), 'QI')).items[0]).toMatchObject({
    kind: 'album',
    id: 'aa31'
  })
  expect((await discover('artistPartnersId', '23', 1, sig(), 'DB')).items[0]).toMatchObject({
    kind: 'artist',
    id: '43'
  })
})
it('5sing separates creator originals, covers and backing tracks', async () => {
  const channels = ['yc', 'fc', 'bz']
  fixture(() => channels.map((c) => '<li><a href="/' + c + '/2.html">同名</a></li>').join(''))
  let i = 0
  for (const kind of ['userId', 'userCoversId', 'userBackingId'] as const) {
    const songs = (await discover(kind, '121', 1, sig(), 'FS')).songs
    expect(songs.map((t) => t.remote?.id)).toEqual([channels[i++] + '_2'])
  }
})
it('HK video cursor is scoped to author and stops when repeated', async () => {
  const cursors: string[] = []
  fixture((u) => {
    cursors.push(u.searchParams.get('ctime')!)
    return {
      errno: 0,
      data: {
        ctime: '123456789123456789',
        results: [{ content: { vid: 923, title: '测试', author: '甲' } }]
      }
    }
  })
  expect((await discover('userId', '181', 1, sig(), 'HK')).more).toBe(true)
  await expect(discover('userId', '182', 2, sig(), 'HK')).rejects.toThrow('cursor')
  expect((await discover('userId', '181', 2, sig(), 'HK')).more).toBe(false)
  expect(cursors).toEqual(['', '123456789123456789'])
})

it('identifies self links by source, kind and ID across detail tabs', () => {
  const artist = { source: 'NC', kind: 'artistVideosId', term: '123', name: '远山乐队' }
  expect(currentEntity(artist, 'NC', 'artist', '123')).toBe(true)
  expect(currentEntity(artist, 'NC', 'artist', '456', '远山乐队')).toBe(false)
  expect(currentEntity(artist, 'QQ', 'artist', '123')).toBe(false)
  expect(currentEntity(artist, 'NC', 'album', '123')).toBe(false)
  expect(currentEntity({ ...artist, kind: 'artist' }, 'NC', 'artist', '123')).toBe(false)
  const album = { ...artist, kind: 'albumId', album: { item: { id: 'abc', name: '山海之间' } } }
  expect(currentEntity(album, 'NC', 'album', undefined, '山海之间')).toBe(true)
  expect(currentEntity(album, 'NC', 'album', 'abc')).toBe(true)
  expect(currentEntity(album, 'NC', 'album', 'other', '山海之间')).toBe(false)
})

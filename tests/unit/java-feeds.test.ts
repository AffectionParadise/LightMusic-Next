import { afterEach, expect, it, vi } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import { checkCatalogue, NotAvailable, resolveMedia } from '../../src/services/media/mediaSources'
import { clearTagCache } from '../../src/services/catalogue/recommendationTags'
import { picture } from '../../src/shared/picture'
import type { BrowseKind } from '../../src/shared/catalogue'

afterEach(() => vi.unstubAllGlobals())
const read = (source: string, kind: BrowseKind, term: string, page = 1) =>
  discover(kind, term, page, new AbortController().signal, source)
function reply(...data: unknown[]) {
  const mock = vi.fn(async (_url: string) => {
    const value = data.shift()
    if (value instanceof Error) throw value
    return value instanceof Response ? value : Response.json(value)
  })
  vi.stubGlobal('fetch', mock)
  return mock
}

const sound = (extra = {}) => ({
  success: true,
  info: { sound: { id: 83, soundstr: '第一集', duration: 17000, ...extra } }
})
const drama = (soundId = 83, dramaId = 27) => ({
  success: true,
  info: {
    drama: { id: 27, name: '同名剧' },
    episodes: { ft: [{ sound_id: soundId, drama_id: dramaId }] }
  }
})
const episode = () => read('ME', 'programSearch', 'id:83')
it('respects the episode fee even when the enclosed song has no fee', async () => {
  const radio = { id: 27, price: 20, radioFeeType: 1, buyed: false }
  const program = { name: '节目', radio, programFeeType: 15, buyed: false, buyedNew: false }
  reply({
    code: 200,
    result: [{}, { buyedNew: true }, { programFeeType: 0 }].map((row, i) => ({
      program: { ...program, id: i + 1, mainSong: { id: i + 100, fee: 0 }, ...row }
    }))
  })
  const [paid, bought, free] = (await read('NC', 'program', '推荐节目')).songs
  for (const purpose of ['play', 'download'] as const) {
    expect(() => checkCatalogue(paid, purpose)).toThrow(NotAvailable)
    expect(() => checkCatalogue(bought, purpose)).not.toThrow()
    expect(() => checkCatalogue(free, purpose)).not.toThrow()
  }
})
it('invalidates the fixed list on catalogue cache clear', async () => {
  const calls = reply({ code: 200, data: { list: [] } }, { code: 200, data: { list: [] } })
  await read('NC', 'hotRadio', '付费电台榜')
  await read('NC', 'hotRadio', '付费电台榜', 2)
  clearTagCache()
  await read('NC', 'hotRadio', '付费电台榜', 2)
  expect(calls).toHaveBeenCalledTimes(2)
})
it('fills only the verified parent of a sound and skips a complete parent', async () => {
  const calls = reply(
    sound(),
    drama(),
    sound({ drama_id: 27 }),
    drama(),
    sound({ drama_id: 27, drama_name: '另一剧' })
  )
  const first = (await episode()).songs[0]
  expect(first).toMatchObject({ album: '同名剧', remote: { id: '83', releaseId: '27' } })
  expect((await episode()).songs[0]).toMatchObject({ album: '同名剧', remote: { releaseId: 27 } })
  expect((await episode()).songs[0].album).toBe('另一剧')
  expect(calls).toHaveBeenCalledTimes(5)
})
it('preserves standalone and conflicting sounds across broken or foreign episode lists', async () => {
  for (const other of [
    drama(91),
    drama(83, 26),
    { success: false },
    new Response('none'),
    new Error('timeout')
  ]) {
    reply(sound(), other)
    const item = (await episode()).songs[0]
    expect(item.album).toBe('')
    expect(item.remote?.releaseId).toBeUndefined()
  }
  reply(sound({ drama_id: 28 }), drama(), sound({ drama_name: '不同季' }), drama())
  expect((await episode()).songs[0]).toMatchObject({ album: '', remote: { releaseId: 28 } })
  expect((await episode()).songs[0].remote?.releaseId).toBeUndefined()
})
it('propagates user cancellation during a secondary drama read', async () => {
  const controller = new AbortController()
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.includes('getsound')) return Response.json(sound())
    controller.abort(new Error('cancelled'))
    throw Error('timeout')
  })
  await expect(discover('programSearch', 'id:83', 1, controller.signal, 'ME')).rejects.toThrow('cancelled')
})
it('uses nested song and program identities, leaving single-batch feeds exhausted', async () => {
  const calls = reply(
    { code: 200, result: [{ id: 91, song: { id: 3, name: '新歌', duration: 12000 } }] },
    {
      code: 200,
      result: [{ id: 71, program: { id: 13, name: '访谈', radio: { id: 22 }, mainSong: { id: 33 } } }]
    }
  )
  expect((await read('ALL', 'new', '推荐新歌')).songs[0].remote?.id).toBe('3')
  expect((await read('NC', 'program', '推荐节目')).songs[0].remote).toMatchObject({
    id: '33',
    programId: 13,
    releaseId: 22
  })
  expect((await read('NC', 'program', '推荐节目', 2)).songs).toEqual([])
  expect(calls).toHaveBeenCalledTimes(2)
})
it('slices a single digital album snapshot by album ID, never by product ID', async () => {
  const products = Array.from({ length: 31 }, (_, i) => ({
    productId: i + 1,
    albumId: 101 + i,
    albumName: '专辑'
  }))
  const calls = reply({
    code: 200,
    products: [products[0], ...products, { productId: 99, albumName: '商品' }]
  })
  const page = (n: number) => read('NC', 'newAlbum', '数字新碟', n)
  expect((await page(1)).items).toHaveLength(30)
  expect(await page(2)).toMatchObject({ total: 31, more: false, items: [{ id: '131' }] })
  expect(calls).toHaveBeenCalledTimes(1)
})
it('keeps short remote pages and fills MV duration only on exact identity', async () => {
  const calls = reply(
    {
      code: 200,
      data: [
        { id: 45, name: '视频' },
        { id: 46, name: '视频二' }
      ],
      more: true
    },
    { code: 200, data: { id: 45, duration: 321000 } },
    { code: 200, data: { id: 75, duration: 40000 } }
  )
  const page = await read('NC', 'mvTop', '独家 MV', 2)
  expect(page.more).toBe(true)
  expect(page.songs.map((t) => t.duration)).toEqual([321, 0])
  expect(new URL(calls.mock.calls[0][0]).searchParams.get('offset')).toBe('30')
  reply({ code: 200, hasMore: true, djRadios: [{ id: 5, name: '电台' }] })
  expect((await read('NC', 'hotRadio', '热门电台', 2)).more).toBe(true)
})
it('uses typed home modules and distinct release pages even without the album directory', async () => {
  const album = { albumAssetCode: 'P52', title: '新专辑', artist: [{ name: '歌手' }] }
  const calls = reply(
    {
      errno: 22000,
      data: [
        { type: 'other', result: [{ ...album, albumAssetCode: 'P77' }] },
        { type: 'album', result: [album, album, { ...album, albumAssetCode: 'T5' }] }
      ]
    },
    { errno: 22000, data: { total: 31, result: [album] } }
  )
  expect((await read('QI', 'newAlbum', '首页专辑')).items).toMatchObject([{ id: 'P52', by: '歌手' }])
  expect(await read('QI', 'newAlbum', '秀动发行', 2)).toMatchObject({ total: 31, more: false })
  expect(new URL(calls.mock.calls[1][0]).searchParams.get('pageNo')).toBe('2')
})
it('preserves drama groups and uses the reward pagination, rejecting stale pages', async () => {
  const a = { id: 3, name: '剧集' }
  reply(
    { success: true, info: [[a], [{ ...a, id: 4 }]] },
    { success: true, info: { ranks: { Datas: [a], pagination: { p: 1, maxpage: 2, count: 31 } } } },
    { success: true, info: { ranks: { Datas: [a], pagination: { p: 1, maxpage: 2, count: 31 } } } }
  )
  const summer = await read('ME', 'hotRadio', '夏季专题')
  expect(summer.items.map((t) => t.description)).toEqual(['夏季专题 · 第 1 组', '夏季专题 · 第 2 组'])
  expect(await read('ME', 'hotRadio', '打赏月榜')).toMatchObject({ more: true, total: 31 })
  await expect(read('ME', 'hotRadio', '打赏月榜', 2)).rejects.toThrow('schema page')
})
it('preserves global collection and recording IDs independently of file hashes', async () => {
  const list = { global_collection_id: 'collection_3_212_59_0', name: '歌单', count: 48 }
  const recording = {
    album_audio_id: 17,
    songname: '歌曲',
    hash_128: 'bad',
    ori_album_id: 31,
    timelength_128: 123000
  }
  reply(
    {
      status: 1,
      data: {
        info: [list, { ...list, global_collection_id: 'collection_private', is_pri: 1 }],
        has_next: 1
      }
    },
    { status: 1, data: { song_info_list: [recording] } }
  )
  const page = await read('KG', 'recommended', '音效歌单')
  expect(page.items).toMatchObject([
    { id: list.global_collection_id, kgGlobalId: list.global_collection_id, trackCount: 48 }
  ])
  const item = (await read('KG', 'new', '首页发现')).songs[0]
  expect(item).toMatchObject({
    duration: 123,
    remote: { id: '17', kgMixId: '17', hash: '', releaseId: 31 }
  })
})
it('deduplicates nested playlist columns before the item cap and refreshes only the first page', async () => {
  const rows = Array.from({ length: 123 }, (_, i) => ({ resType: 2021, resId: i + 1, txt: '列表' }))
  const calls = reply(
    {
      code: '000000',
      data: {
        contents: [
          {
            title: '精选',
            contents: [{ contents: rows }, rows[0], { resType: 1, resId: 444, txt: '非歌单' }]
          }
        ]
      }
    },
    { code: '000000', data: { contents: [] } }
  )
  const page = (n: number) => read('MG', 'recommended', '歌单广场', n)
  expect(await page(1)).toMatchObject({ total: 123, more: true })
  expect(await page(5)).toMatchObject({
    more: false,
    items: [{ id: '121', description: '精选' }, { id: '122' }, { id: '123' }]
  })
  expect((await page(1)).items).toEqual([])
  expect(calls).toHaveBeenCalledTimes(2)
})
it('retains Bilibili parent identity and catalogue restrictions without trusting download grants', async () => {
  const video = { title: '视频', aid: 25, cid: 24, bvid: 'BV1MN4y177PB', rights: { pay: 1, download: 0 } }
  reply({ code: 0, data: { list: [video, { ...video, bvid: 'bad' }] } })
  const page = await read('BI', 'mvTop', '入站必刷')
  expect(page.songs).toMatchObject([{ remote: { id: video.bvid }, restricted: true, noDownload: true }])
})
it('preserves long Haokan IDs, isolates the poster path and rejects mismatched detail IDs', async () => {
  const poster = '//f7.baidu.com/it/u=123,456&fm=222&app=106&f=JPEG'
  const id = '11202018352402985842'
  reply(
    {
      errno: 0,
      data: { apiData: [{ id, title: '短片', time_length: '09:47', poster: poster + '?w=70' }] }
    },
    {
      data: {
        apiData: {
          curVideoMeta: {
            id: '123',
            duration: 587,
            clarityUrl: [{ key: 'hd', url: 'https://vdept3.bdstatic.com/test.mp4' }]
          }
        }
      }
    }
  )
  const [video] = (await read('HK', 'mvTop', '猜你喜欢')).songs
  expect(video).toMatchObject({ duration: 587, remote: { id, albumThumbUrl: 'https:' + poster } })
  expect(picture(poster.replace('f7.', 'x.'))).toBeUndefined()
  expect(picture(poster + '/extra')).toBeUndefined()
  await expect(resolveMedia(video, new AbortController().signal, 720, 'play')).rejects.toThrow(NotAvailable)
})

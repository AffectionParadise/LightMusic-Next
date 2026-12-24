import { afterEach, expect, it, vi } from 'vitest'
import { browse } from '../../src/services/sources/nc/browse'

afterEach(() => vi.unstubAllGlobals())

it('keeps NetEase chart track samples out of the subtitle', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const path = new URL(url).pathname
    if (path.endsWith('/toplist/detail'))
      return Response.json({
        code: 200,
        list: [{
          id: 1,
          name: '飙升榜',
          trackCount: 100,
          updateFrequency: '刚刚更新',
          coverImgUrl: 'https://p1.music.126.net/chart.jpg',
          tracks: [{ first: '歌一' }, { first: '歌二' }, { first: '歌三' }]
        }]
      })
    if (path.endsWith('/toplist/detail/v2'))
      return Response.json({ code: 200, data: [{ name: '官方榜', list: [{ id: 1 }] }] })
    throw Error('unexpected path ' + path)
  }))

  const result = await browse({
    kind: 'rank',
    source: 'NC',
    term: '',
    page: 1,
    signal: new AbortController().signal,
    aggregate: false
  })

  expect(result.items[0]).toMatchObject({
    name: '飙升榜',
    by: '官方榜 · 刚刚更新',
    preview: ['歌一', '歌二', '歌三']
  })
  expect(result.items[0].by).not.toContain('歌一')
})

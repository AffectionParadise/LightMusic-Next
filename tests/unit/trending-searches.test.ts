import { afterEach, expect, it, vi } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'

afterEach(() => vi.unstubAllGlobals())

const words = Array.from({ length: 50 }, (_, i) => '热搜' + (i + 1))
const read = (source: string) => discover('trends', '', 1, new AbortController().signal, source)

it('returns the entire ranked chart through discover without mixing in typed suggestions', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json({
      suggest_words: [{ keyword: '推荐' }],
      search_chart_block: {
        charts: [{ title: '热搜榜', content: [...words, '', words[0]].map((keyword) => ({ keyword })) }]
      }
    })
  )
  expect((await read('QS')).notes).toEqual(words)
})

it('keeps all Migu hotword groups in order and excludes unrelated discovery words', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json({
      data: {
        hotwords: [words.slice(0, 20), words.slice(19)].map((group) => ({
          hotwordList: group.map((word) => ({ word }))
        })),
        discovery: [{ word: '搜索发现' }]
      }
    })
  )
  expect((await read('MG')).notes).toEqual(words)
})

it('requests the full Ximalaya hotword list and retains every valid response item', async () => {
  const fetch = vi.fn(async (url: string) => {
    expect(new URL(url).searchParams.get('size')).toBe('50')
    return Response.json({ ret: 200, data: { hots: [...words, '', words[1]] } })
  })
  vi.stubGlobal('fetch', fetch)
  expect((await read('XM')).notes).toEqual(words)
  expect(fetch).toHaveBeenCalledTimes(1)
})

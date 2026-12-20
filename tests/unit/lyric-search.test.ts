import { afterEach, expect, it, vi } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import { lyricHit } from '../../src/services/lyrics/lyricSearch'

afterEach(() => vi.unstubAllGlobals())

function marked(term: string, ...fields: unknown[]) {
  const hit = lyricHit(term, ...fields)
  return hit?.ranges.map(([start, end]) => hit.text.slice(start, end))
}

it('keeps the original text and UTF-16 offsets when matching repeated words, breaks and timed syllables', () => {
  expect(marked('hello world', '[00:12.24]🎶Ｈello, WORLD! hello&nbsp;World')).toEqual([
    'Ｈello, WORLD',
    'hello World'
  ])
  expect(marked('晚风', ['[1200,500]<0,250,0>晚', '<250,250,0>风'])).toEqual(['晚\n风'])
  expect(marked('晚风', '<b>晚</b>，<em class="keyword">风</em>，晚风')).toEqual(['晚，风', '晚风'])
  expect(marked('🎵', '🎶🎵🎵')).toEqual(['🎵', '🎵'])
  expect(marked('C++', '我爱 C++')).toEqual(['C++'])
})
it('prefers a literal phrase, then highlights only nearby words that appear in the lyric', () => {
  expect(marked('I love you', 'I loved you', 'I love you')).toEqual(['I love you'])
  expect(marked('I love you', 'I loved you')).toEqual(['I', 'love', 'you'])
  expect(marked('海阔天空', '天空海阔')).toEqual(['天空', '海阔'])
  expect(marked('一路 阳光', '一路向前\n阳光明媚')).toBeUndefined()
})
it('never substitutes metadata, raw markup, or a different lyric for an absent match', () => {
  expect(
    lyricHit('晚风', [null, {}, '歌曲名 晚风', '作曲：晚风', '歌手名 晚风', '[ti:晚风]', '春天'])
  ).toBeUndefined()
  expect(lyricHit('   ', '春天')).toBeUndefined()
  expect(lyricHit('晚风', '@migu music@\r\n晚风 - 小雨\r\n让晚风吹过')?.text).toBe('让晚风吹过')
  expect(lyricHit('晚风', '[00:00]晚风[00:01]词Lyricist：小雨[00:02]让晚风吹过')?.text).toBe('让晚风吹过')
  expect(lyricHit('晚风', '[00:00]这晚风 - 葵\n作词:林\n作曲:林')).toBeUndefined()
  expect(lyricHit('晚风', '晚风 - 葵\n词：小雨\n又见晚风')?.text).toBe('又见晚风')
  expect(lyricHit('晚风', '过路人<br/>晚风 &amp; 星光<img src=x onerror=alert(1)>')?.text).toBe(
    '晚风 & 星光'
  )
})
it('keeps a distant keyword in a short excerpt without cutting a surrogate pair', () => {
  const hit = lyricHit('晚风', '🎶'.repeat(300) + '晚风' + '🎶'.repeat(100))!
  expect(hit.text.length).toBeLessThan(80)
  expect(encodeURIComponent(hit.text)).toBeTruthy()
  expect(hit.text.slice(...hit.ranges[0])).toBe('晚风')
  expect(hit.text).toMatch(/^….+…$/u)
})
it('joins excerpts to valid song IDs across four engines without writing them into the playback library', async () => {
  const request = vi.fn(async (input: string) => {
    switch (new URL(input).pathname) {
      case '/api/v3/song/detail':
        return Response.json({
          songs: [
            { id: 100, h: { br: 320000 } },
            { id: 99, sq: { br: 900000 } }
          ]
        })
      case '/eapi/cloudsearch/pc':
        return Response.json({
          code: 200,
          result: {
            songs: [
              { id: 98, lyrics: ['错误晚风'] },
              {
                id: 99,
                name: '网易云',
                album: { picUrl: 'https://p1.music.126.net/song.jpg' },
                lyrics: ['[00:01.00]海上的<b>晚风</b>']
              },
              { id: 100, name: '空片段' }
            ]
          }
        })
      case '/v1/search/lyric':
        return Response.json({
          status: 1,
          data: { lists: [{ MixSongID: 100, SongName: '酷狗', Lyric: '<em>晚风</em>轻轻吹  月光落下来' }] }
        })
      case '/cgi-bin/musicu.fcg':
        // Return an unrelated track first and omit one requested track. Excerpts
        // must stay with the search hits even when the batch is sparse.
        return Response.json({
          code: 0,
          req: {
            code: 0,
            data: {
              tracks: [
                { id: 900, mid: 'other', title: '无关', interval: 60 },
                { id: 102, mid: 'mid2', title: 'QQ2', interval: 182 }
              ]
            }
          }
        })
      case '/cgi-bin/musics.fcg':
        return Response.json({
          req: {
            data: {
              body: {
                song: { list: [] },
                lyric: {
                  list: [
                    {
                      songInfo: { mid: 'mid1', title: 'QQ' },
                      content: '晚风 - 歌手\n词：晚风\n夏夜的晚风'
                    },
                    { mid: 'mid2', title: 'QQ2', lyric_hilight: '<b>晚风</b>来了' }
                  ]
                }
              }
            }
          }
        })
      case '/music_search/v3/search/searchAll':
        return Response.json({
          lyricResultData: {
            result: [
              {
                songItem: { copyrightId: 'id1', songName: '咪咕', img2: '/data/oss/art.jpg' },
                multiLyricStr: '晚风路过'
              }
            ]
          }
        })
      default:
        throw Error(input)
    }
  })
  vi.stubGlobal('fetch', request)
  const { songs, lyricHits, failed } = await discover(
    'lyricSearch',
    '晚风',
    1,
    AbortSignal.timeout(2000),
    'ALL'
  )
  expect(failed).toEqual([])
  expect(request).toHaveBeenCalledTimes(6)
  const lookups = request.mock.calls
    .map(([url]) => new URL(url))
    .filter((url) => url.pathname === '/cgi-bin/musicu.fcg')
  expect(lookups).toHaveLength(1)
  expect(JSON.parse(lookups[0].searchParams.get('data')!).req).toMatchObject({
    method: 'CgiGetTrackInfo',
    param: { mids: ['mid1', 'mid2'] }
  })
  expect(songs.find((song) => song.title === 'QQ2')?.duration).toBe(182)
  expect(songs.find((song) => song.title === 'QQ')?.duration).toBe(0)
  expect(songs.find((t) => t.title === '网易云')?.remote?.qualityType).toBe(1)
  expect(songs.find((t) => t.title === '空片段')?.remote?.qualityType).toBe(2)
  const lines = Object.fromEntries(songs.map((t) => [t.title, lyricHits?.[t.id]?.text]))
  expect(lines).toEqual({
    网易云: '海上的晚风',
    空片段: undefined,
    酷狗: '晚风轻轻吹\n月光落下来',
    QQ: '夏夜的晚风',
    QQ2: '晚风来了',
    咪咕: '晚风路过'
  })
  expect(songs.find((t) => t.source === 'MG')?.remote?.albumThumbUrl).toBe(
    'https://d.musicapp.migu.cn/data/oss/art.jpg'
  )
  expect(JSON.stringify(songs)).not.toContain('晚风')
})

it('stops a NetEase lyric search at the last result even with a full final page', async () => {
  const songs = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: '同名歌曲', lyrics: ['晚风'] }))
  vi.stubGlobal('fetch', async () => Response.json({ code: 200, result: { songs, songCount: 60 } }))
  const page = (n: number) => discover('lyricSearch', '晚风', n, AbortSignal.timeout(2000), 'NC')
  expect((await page(1)).more).toBe(true)
  expect((await page(2)).more).toBe(false)
  vi.stubGlobal('fetch', async () => Response.json({ code: 200, result: { songs: songs.slice(0, 1) } }))
  expect((await page(1)).more).toBe(false)
})

it('fills metadata-only Migu hits from first-party LRC, keeping partial failures local', async () => {
  const base = 'https://d.musicapp.migu.cn/data/oss/resource/'
  const request = vi.fn(async (url: string) => {
    if (url.startsWith('https://jadeite.migu.cn/'))
      return Response.json({
        lyricResultData: {
          result: [
            {
              copyrightId: 'm1',
              songName: '一',
              multiLyricStr: '歌曲名 晚风\n作词:小叶',
              lrcUrl: base + '1'
            },
            { copyrightId: 'm2', songName: '二', multiLyricStr: '遇见晚风', lrcUrl: base + '2' },
            { copyrightId: 'm3', songName: '三', lrcUrl: base + '3' },
            { copyrightId: 'm4', songName: '四', lrcUrl: 'https://example.org/a.lrc' }
          ]
        }
      })
    if (url === base + '1') return new Response('[00:12.00]轻柔的晚风')
    return new Response(null, { status: 404 })
  })
  vi.stubGlobal('fetch', request)
  const { songs, lyricHits } = await discover('lyricSearch', '晚风', 1, AbortSignal.timeout(2000), 'MG')
  expect(request.mock.calls.slice(1).map(([url]) => url)).toEqual([base + '1', base + '3'])
  expect(songs.map((t) => lyricHits?.[t.id]?.text)).toEqual([
    '轻柔的晚风',
    '遇见晚风',
    undefined,
    undefined
  ])
})

import { afterEach, it, expect, vi } from 'vitest'
import * as netease from '../../src/services/search/searchApi'
import { duration, timestamp } from '../../src/shared/model'
import { matchSources, alternateKeywords, sameRecording } from '../../src/core/match'
import { alternatives, alternativeBatches } from '../../src/services/online'
import { remoteTrack } from '../../src/services/media/remote'
const track = (title: string, artist = 'Disney、Shakira', duration = 200, source = 'NC', album = 'Album') =>
  remoteTrack(source, '13', title, artist, album, duration)[0]
const ref = track('Zoo', undefined, 200, 'KG')
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
it('matches a lyric subtitle confirmed by the single title in both directions', () => {
  const album = '小熊 (依然依然)'
  const kg = track('小熊', '金志文', 228, 'KG', album)
  const kw = track(album, '金志文', 228, 'KW', '小熊（依然依然）')
  const other = track('小熊', '金志文', 229, 'NC', '男人局')
  expect(matchSources(kg, [other, kw])).toEqual([kw, other])
  expect(sameRecording(kg, kw)).toBe(true)
  expect(sameRecording(kw, kg)).toBe(true)
  expect(alternateKeywords(kw)).toBe('小熊 金志文')
  for (const label of ['伴奏', '现场', 'remix', 'Live', 'Part 2', '钢琴版']) {
    const name = '小熊 (' + label + ')'
    expect(sameRecording({ ...kg, album: name }, { ...kw, title: name, album: name })).toBe(false)
  }
  expect(sameRecording(kg, { ...kw, album: '男人局' })).toBe(false)
  expect(sameRecording(kg, { ...kw, duration: 224 })).toBe(false)
  expect(sameRecording(kg, { ...kw, artist: '其他' })).toBe(false)
})
it('distinguishes missing lengths from valid zero playback positions', () => {
  expect([0, -1, NaN, Infinity, 171].map(duration)).toEqual(['--:--', '--:--', '--:--', '--:--', '02:51'])
  expect(timestamp(0)).toBe('00:00')
})
it('checks the exact Kuwo album before a Qishui song with no album and keeps downloads separate', async () => {
  const name = '橘子酸sour orange',
    artist = '那艺娜',
    album = '橘子酸'
  const original = track(name, artist, 171, 'QQ', album)
  vi.stubGlobal('fetch', async (input: string) => {
    const host = new URL(input).hostname
    if (host === 'search.kuwo.cn')
      return Response.json({
        abslist: [album, '精选集'].map((ALBUM, i) => ({
          MUSICRID: 'MUSIC_' + (80 + i),
          SONGNAME: name,
          ARTIST: artist,
          ALBUM,
          DURATION: 171,
          payInfo: { play: '1111' }
        }))
      })
    if (host === 'api.qishui.com')
      return Response.json({
        result_groups: [
          {
            data: [
              {
                entity: {
                  track: {
                    id: '512',
                    name: '橘子酸Sour orange',
                    artists: [{ name: artist }],
                    duration: 171000
                  }
                }
              }
            ]
          }
        ]
      })
    throw Error('offline')
  })
  const signal = AbortSignal.timeout(3000)
  const matched = await alternatives(original, signal)
  expect(matched.map((t) => t.source)).toEqual(['KW', 'QS'])
  expect(matched[0].album).toBe(album)
  const downloads = await alternativeBatches(original, signal, 'download').next()
  expect(downloads.value).toMatchObject([{ source: 'QS' }])
  expect((await alternatives(original, signal, true)).filter((t) => t.source === 'KW')).toHaveLength(2)
})
it('ranks the Java MusicSourceChecks recordings in original order of relevance', () => {
  const exact = track('Zoo'),
    credit = track('Zoo (From "Zootopia 2")', undefined, 201)
  expect(
    matchSources(ref, [
      ref,
      credit,
      track('Zoo (Live)'),
      track('Zoo (Cover)'),
      track('Zoo (Instrumental)'),
      track('Zoo', undefined, 215),
      exact
    ])
  ).toEqual([exact, credit])
  expect(alternateKeywords(credit)).toBe('zoo Disney Shakira')
  expect(matchSources({ ...credit, source: 'KG' }, [track('Zoo (From "Other Film")')])).toEqual([])
})
it('uses a second scoring pass for a pending duration as in MusicSourceChecks', () => {
  const original = track('慢慢走', '刘烨溦', 180, 'KG'),
    sub = track('慢慢走（天黑月亮还不睡）', '刘烨溦', 0)
  expect(matchSources(original, [sub], { pending: true })).toEqual([sub])
  expect(matchSources(original, [sub])).toEqual([])
  sub.duration = 180
  expect(matchSources(original, [sub])).toEqual([sub])
  expect(matchSources(original, [{ ...sub, album: '其他' }])).toEqual([])
})
it('compares featured artist sets and Chinese script variants with bounded duration differences', () => {
  const original = track('花园', '張三 / 李四', 180, 'KG')
  const exact = track('花园', '李四 feat. 張三', 182),
    converted = track('花园', '张三、李四', 180)
  expect(
    matchSources(original, [
      converted,
      exact,
      track('花园', '张三、李四', 183),
      track('花园', '张三、王五', 180)
    ])
  ).toEqual([exact, converted])
  expect(matchSources(original, [track('花园', '群星', 180)])).toEqual([])
  expect(matchSources(original, [track('花园', '群星', 180)], { manual: true })).toHaveLength(1)
})
it.each([
  'Live',
  '演唱會版',
  '伴奏',
  'ピアノ',
  'Off Vocal',
  'Club Mix',
  'Remastered',
  '钢琴版',
  'SlowEd + Reverb',
  '重新錄製',
  'demo',
  '翻唱',
  'Acoustic Version',
  'Sped Up',
  '卡拉OK',
  'Radio Edit'
])('separates %s', (label) => {
  expect(matchSources(ref, [track('Zoo (' + label + ')')])).toEqual([])
})
it('rejects distinct years, concert venues and fuzzy numeric changes', () => {
  expect(
    matchSources(track('Zoo (Live in Tokyo)', undefined, 200, 'KG'), [track('Zoo (Live in London)')])
  ).toEqual([])
  const orig = track('A beautiful garden 1', undefined, 200, 'KG')
  expect(
    matchSources(orig, [
      track('A beautifu1 garden 1'),
      track('A beautiful garden 2'),
      track('A beautifull garden 1', undefined, 203),
      track('A beautifull garden 1')
    ])
  ).toHaveLength(1)
})
it('supplements bilingual searches with Japanese names, preserving the original track', async () => {
  const song = track('晴天（はれ）', '歌手', 180, 'KW')
  expect(alternateKeywords(song)).toBe('はれ 歌手')
  const queries: string[] = []
  vi.stubGlobal('fetch', async () => {
    throw Error('offline')
  })
  vi.spyOn(netease, 'ncSearch').mockImplementation(async (term, type, page) => {
    expect([type, page]).toEqual([1, 1])
    queries.push(term)
    return {
      songs:
        term === 'はれ 歌手'
          ? [{ id: 20, name: 'はれ', duration: 180000, artists: [{ name: '歌手' }] }]
          : []
    }
  })
  const result = await alternatives(song, AbortSignal.timeout(2000))
  expect(queries).toEqual(['晴天（はれ） 歌手', 'はれ 歌手'])
  expect(result.map((t) => t.title)).toEqual(['はれ'])
  expect(song.title).toBe('晴天（はれ）')
})
it('tries an alias only when the first set was exhausted, without reusing failed candidates', async () => {
  const original = track('晴天（はれ）', '歌手', 180, 'KW')
  const queries: string[] = []
  vi.stubGlobal('fetch', async () => {
    throw Error('offline')
  })
  vi.spyOn(netease, 'ncSearch').mockImplementation(async (term, type, page) => {
    expect([type, page]).toEqual([1, 1])
    queries.push(term)
    const songs = [{ id: 20, name: original.title, duration: 180000, artists: [{ name: '歌手' }] }]
    if (term === 'はれ 歌手') songs.push({ ...songs[0], id: 21, name: 'はれ' })
    return { songs }
  })
  const batches = alternativeBatches(original, AbortSignal.timeout(4000))
  const first = await batches.next()
  expect(queries).toEqual(['晴天（はれ） 歌手'])
  expect(first.value).toMatchObject([{ title: original.title }])
  const second = await batches.next()
  expect(queries).toEqual(['晴天（はれ） 歌手', 'はれ 歌手'])
  expect(second.value).toMatchObject([{ title: 'はれ' }])
  expect((await batches.next()).done).toBe(true)
})

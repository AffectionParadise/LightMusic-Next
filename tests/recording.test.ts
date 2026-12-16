import { afterEach, it, expect, vi } from 'vitest'
import { matchSources, alternateKeywords } from '../src/core/match'
import { alternatives } from '../src/services/online'
import { remoteTrack } from '../src/services/remote'
const track = (title: string, artist = 'Disney、Shakira', duration = 200, source = 'NC', album = 'Album') =>
  remoteTrack(source, '13', title, artist, album, duration)[0]
const ref = track('Zoo', undefined, 200, 'KG')
afterEach(() => vi.unstubAllGlobals())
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
  vi.stubGlobal('fetch', async (url: string) => {
    if (!url.includes('music.163.com')) throw Error('offline')
    const term = new URL(url).searchParams.get('s')!
    queries.push(term)
    return Response.json({
      result: {
        songs:
          term === 'はれ 歌手'
            ? [{ id: 20, name: 'はれ', duration: 180000, artists: [{ name: '歌手' }] }]
            : []
      }
    })
  })
  const result = await alternatives(song, AbortSignal.timeout(2000))
  expect(queries).toEqual(['晴天（はれ） 歌手', 'はれ 歌手'])
  expect(result.map((t) => t.title)).toEqual(['はれ'])
  expect(song.title).toBe('晴天（はれ）')
})

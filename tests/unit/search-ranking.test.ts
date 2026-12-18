import { it, expect } from 'vitest'
import { orderResults, createRanker, hitKey, type Hit } from '../../src/core/searchOrder'
import { searchMatcher } from '../../src/core/searchRelevance'

type Sample = [string, string, Partial<Hit>?]
const cases: [string, Sample, Sample][] = [
  ['小熊 金志文', ['小熊', '甲'], ['小熊（依然依然）', '金志文']],
  ['晴天', ['远山', '甲'], ['晴天 (Live)', '乙']],
  ['晴天 现场', ['远山（现场）', '甲'], ['晴天 (Live)', '乙']],
  ['小酒窝 林俊杰 蔡卓妍', ['小酒窝', '林俊杰'], ['小酒窝', '蔡卓妍 / 林俊杰']],
  ['孫燕姿 遇見', ['遇見', '甲'], ['遇见', '孙燕姿']],
  ['A+B', ['AB', '甲'], ['A+B', '乙']],
  ['Oli', ['远山', '甲'], ['Olive', '乙']],
  ['星河', ['星河', '甲'], ['远山', '乙', { lyricHit: { text: '穿越星河' } }]],
  ['晴天 周杰伦', ['晴天', '甲'], ['晴天', '周杰伦']],
  ['晴天', ['晴天', '甲', { suggestion: true }], ['晴天', '乙']]
]

it.each(cases)('ranks the intended result for %s regardless of provider order', (q, a, b) => {
  const groups = [a, b].map(([title, artist, extra], i) => [
    { id: i ? 'B' : 'A', source: i ? 'KG' : 'NC', title, artist, ...extra }
  ])
  for (const input of [groups, groups.slice().reverse()]) {
    const result = createRanker(q, true, false, { kind: q === '星河' ? 'lyricSearch' : 'music' })(input)
    expect(
      result.map((r) => r.item.id),
      JSON.stringify(result.map((r) => r.match))
    ).toEqual(['B', 'A'])
  }
})

it.each([
  ['music', 'Live', 'Live', 0],
  ['music', 'Oli', 'Olive', 3],
  ['music', '晴天 现场 伴奏', '晴天 (Live Instrumental)', 0],
  ['music', '晴天 现场 伴奏', '晴天 (Live)', 2],
  ['music', '晴天 现场', '晴天 (Remix)', 3],
  ['music', '晴天 现场', '晴天', 2],
  ['music', '晴天 现场', '晴天（ライブ）', 0],
  ['music', '晴天 现场', '晴天（現場）', 0],
  ['music', '晴天 (2020 Live)', '晴天 (2019 Live)', 3],
  ['music', 'Bad Guy', 'Bad Guy', 0],
  ['music', '晴天', '晴天 (Live)', 1],
  ['artist', '孙燕姿', '孫燕姿', 1],
  ['artist', '张三', '某某', 4],
  ['album', '专辑2', '专辑12', 4],
  ['playlist', '现场 轻摇滚', '轻摇滚精选现场', 1],
  ['programSearch', '音乐现场 第2期', '音乐现场 第02期', 1],
  ['programSearch', '音乐现场 第2期', '音乐现场 第12期', 4],
  ['radio', '节目现场', '节目现场', 0],
  ['user', 'A+B', 'AB', 3],
  ['user', 'C#', 'C#', 0],
  ['user', '++', '--', 4],
  ['user', '++', '++', 0],
  ['mv', '黄昏 现场', '黄昏 (Live)', 0],
  ['lyricSearch', '星河', '星河', 3]
] as const)('%s honors %s against %s', (kind, q, title, grade) => {
  expect(searchMatcher(q, kind)({ id: 'x', title, by: '张三' }).grade).toBe(grade)
})

it('matches album, artist order, multiword credits, missing fields and whole names', () => {
  const hit = { id: 'a', title: 'Bad Guy', artist: 'Billie Eilish', album: 'Live' }
  for (const q of [
    'Billie Eilish Bad Guy',
    'Bad Guy Billie Eilish',
    'Bad GuyBillie Eilish',
    'Billie EilishBad Guy'
  ])
    expect(searchMatcher(q, 'music')(hit).grade, q).toBe(0)
  const song = { id: 'x', title: '晴天', artist: '周杰伦', album: '叶惠美' }
  for (const q of ['晴天周杰伦', '晴天 叶惠美', '晴天 周杰伦 叶惠美', '晴天周杰伦叶惠美'])
    expect(searchMatcher(q, 'music')(song).grade, q).toBe(0)
  const duet = searchMatcher('小酒窝 林俊杰 蔡卓妍', 'music')
  expect(duet({ ...song, title: '小酒窝', credits: [{ name: '蔡卓妍' }, { name: '林俊杰' }] }).grade).toBe(
    0
  )
  expect(duet({ ...song, title: '小酒窝', artist: '未知歌手' }).grade).toBe(2)
  expect(duet({ ...song, title: '小酒窝', artist: '蔡卓妍' }).grade).toBe(2)
  expect(duet({ ...song, title: '小酒窝', artist: '周杰伦' }).grade).toBe(3)
  expect(duet({ ...song, title: '小酒窝', artist: '林俊杰' }).grade).toBe(2)
  expect(
    searchMatcher('日记 33首', 'playlist')({ id: '0', name: '日记', by: '33首' }).grade
  ).toBeGreaterThan(1)
  expect(searchMatcher('日记 甲', 'radio')({ id: '0', name: '日记', by: '甲' }).grade).toBe(0)
})
it('does not change source text, raw lyric ranges, or trust lyrics for music queries', () => {
  const row = {
    id: 'a',
    title: '别的歌',
    lyricHit: {
      text: '星，河',
      ranges: [
        [0, 1],
        [2, 3]
      ]
    }
  }
  const before = structuredClone(row)
  expect(searchMatcher('星河', 'lyricSearch')(row).grade).toBe(1)
  expect(searchMatcher('星河', 'music')(row).grade).toBe(4)
  expect(row).toEqual(before)
})

const track = (id: string, source: string, duration = 200, album = '发行') => ({
  id,
  title: '晴天',
  artist: '甲',
  duration,
  album,
  source
})
it('diversifies tied recordings without deleting rows, changing tiers or chaining durations', () => {
  const a = track('1', 'NC'),
    b = track('1', 'KG', 201),
    c = track('1', 'QQ', 202),
    d = track('1', 'MG', 200, '')
  const live = { ...d, id: 'live', title: '晴天 (Live)' }
  const groups = [[a, a], [b], [c], [d], [live]]
  const ranked = orderResults(groups, '晴天', true)
  expect(ranked).toEqual([a, c, d, b, live])
  expect(new Set(ranked.map(hitKey)).size).toBe(5)
  expect(orderResults(groups, '晴天', true, true)).toEqual([a, b, c, d, live])
  expect(orderResults(groups, '晴天', true, false, [b])).toEqual([b, c, d, a, live])
  expect(orderResults(groups, '晴天', true, false, [], { kind: 'mv' })).toEqual([a, b, c, d, live])
  expect(orderResults(groups, '晴天', true, false, [], { legacy: true })).toEqual([a, b, c, d, live])
})
it('only fuses corroborated recording groups and counts one vote per source', () => {
  const a = track('1', 'NC', 200, '独有'),
    b = track('2', 'KG'),
    c = track('3', 'QQ')
  const again = { ...b, id: 'copy' }
  for (const fusion of [10, 60]) {
    const rank = createRanker('晴天', true, false, { fusion })
    expect(rank([[a], [b, again]])[0].item).toBe(a)
    expect(rank([[a], [b, again], [c]])[0].item).toBe(b)
  }
})
it('limits spelling experiments to weak long music queries without version and digit constraints', () => {
  const wrong = { title: 'unrelated', id: '1' },
    target = { title: 'yellow', id: '2' }
  const rank = (q: string, rows: Hit[]) => createRanker(q, true, false, { fuzzy: true })([rows])
  expect(rank('yellaw', [wrong, target])[0].match.reason).toBe('one-edit')
  for (const q of ['yellaw live', 'yell0w', 'helo']) expect(rank(q, [wrong, target])[0].item).toBe(wrong)
  expect(rank('yellaw', [wrong, target, { title: 'yellaw', id: '3' }])[2].match.reason).toBe('none')
})

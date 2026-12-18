import { it, expect } from 'vitest'
import { pinyin } from 'pinyin-pro'
import { createRanker, hitKey, type Hit, type RankOptions } from '../../src/core/searchOrder'
import { searchKinds } from '../../src/shared/lookup'

type Label = Hit & { label: number; recording: string; clash?: boolean }
type Case = { kind: string; term: string; groups: Label[][]; intent: string }
const words = ['海風', '花園', '黃昏', '機場', '大橋', '愛情', '小鎮', '紙鳶', '詩篇']
const endings = ['日记', '童话', '序曲', '随笔', '诗集']
const sources = ['NC', 'KG', 'QQ', 'KW', 'MG', 'QI', 'HF', 'GG', 'FS', 'QS']
const phonetic = (s: string) => pinyin(s, { toneType: 'none' }).replaceAll(' ', '')
const aliases = [
  '冬天的雪',
  '孤独的海',
  '晚安小城',
  '黑色星球',
  '月光漫步',
  '飞行日记',
  '灯塔之歌',
  '我的家乡',
  '蓝色天空'
]
const english = ['Autumn', 'Winter', 'Forest', 'Wonder', 'Yellow', 'Jungle', 'Sunset', 'Morning', 'Purple']
// Labels are fixed before looking at either order. Unrelated rows are explicit
// negatives. Synthetic provider IDs exercise identity, not real catalogue support.
function sample(kind: string, i: number): Case {
  const w = Math.floor(i / 5),
    mode = i % 5
  const name = words[w] + endings[mode]
  const artist = '乐团' + String.fromCharCode(65 + w)
  let term = name,
    intent = 'literal'
  const row = (title: string, label: number, extra: Partial<Label> = {}): Label => ({
    id: '',
    title,
    artist,
    album: '专辑' + i,
    duration: 200,
    label,
    recording: title,
    ...extra
  })
  let targets = [row(name, 3)]
  let negatives = [row(name + '精选', 1), row('远山', 0)]
  if (kind === 'music' || kind === 'mv') {
    if (mode === 0) {
      term = name + ' 现场'
      intent = 'live'
      targets = [row(name + ' (Live)', 3)]
      negatives = [row(name + ' (Remix)', 0, { clash: true }), row(name, 1), row('音乐现场', 0)]
    } else if (mode === 1) {
      intent = 'duet'
      term = name + ' ' + artist + ' 阿蓝'
      targets = [row(name, 3, { artist: '阿蓝 / ' + artist })]
      negatives = [row(name, 1), row(name, 0, { artist: '阿黄' })]
    } else if (mode === 2) {
      intent = 'credit'
      term = artist + ' ' + name
      targets = [row(name + '（电影插曲）', 3)]
      negatives = [row(name, 0, { artist: '其他人' }), row(name, 1, { artist: '' })]
    } else if (mode === 3 && kind === 'music') {
      intent = 'typo'
      term = english[w] + 'Sundxy'
      targets = [row(english[w] + 'Sunday', 3)]
      negatives = [row('Spring', 0)]
    } else if (mode === 4 && kind === 'music') {
      intent = 'pinyin'
      term = phonetic(aliases[w])
      targets = [row(aliases[w], 3)]
      negatives = [row('山河', 0)]
    }
  } else if (kind === 'lyricSearch') {
    intent = 'excerpt'
    targets = [
      row('歌曲甲', 3, { lyricHit: { text: '风中的' + name } }),
      row('歌曲乙', 2, { lyricHit: { text: words[w] + '，' + endings[mode] } })
    ]
    negatives = [row(name, 0), row(name + '精选', 0)]
  } else if (kind === 'programSearch') {
    intent = 'episode'
    term = name + ' 第' + (mode + 1) + '期'
    targets = [row(name + ' 第0' + (mode + 1) + '期', 3)]
    negatives = [row(name + ' 第1' + (mode + 1) + '期', 0), row(name, 1)]
  } else if (kind === 'playlist' && mode % 2 === 0) {
    intent = 'theme'
    term = words[w] + ' ' + endings[mode]
    targets = [row(endings[mode] + '精选' + words[w], 3)]
    negatives = [row(words[w], 1), row('其他', 0)]
  } else if (['album', 'playlist', 'radio'].includes(kind)) {
    intent = 'creator'
    term = name + ' ' + artist
    negatives = [row(name, 0, { artist: '某人' }), row(name, 1, { artist: '' })]
  } else if (kind === 'artist' || kind === 'user') {
    intent = 'symbols'
    term = name + '+A'
    targets = [row(term, 3)]
    negatives = [row(name + 'A', 0), row(name, 1)]
  }
  const rows = [...negatives, ...targets, ...Array.from({ length: 12 }, (_, j) => row('其他' + j, 0))]
  if (!['music', 'lyricSearch', 'programSearch', 'mv'].includes(kind)) {
    for (const r of rows) {
      r.name = r.title
      r.by = r.artist
      r.kind = kind
      delete r.title
      delete r.artist
    }
  }
  const groups: Label[][] = Array.from({ length: 4 }, () => [])
  for (const [j, t] of rows.entries()) {
    const site = j % 4
    t.source = sources[(site + i) % sources.length]
    t.id = String(j)
    groups[site].push(t)
  }
  return { kind, term, groups, intent }
}

const variants: Record<string, RankOptions> = {
  baseline: { legacy: true },
  ranking: { diversity: false },
  diversity: {},
  k10: { fusion: 10 },
  k60: { fusion: 60 },
  spelling: { fuzzy: true },
  pinyin: { phonetic },
  both: { fuzzy: true, phonetic }
}
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length
const round = (n: number) => Math.round(n * 10000) / 10000
const dcg = (rows: Label[]) =>
  rows.slice(0, 10).reduce((s, r, i) => s + (2 ** r.label - 1) / Math.log2(i + 2), 0)
function measure(c: Case, options: RankOptions) {
  const raw = c.groups.flat()
  const rows = createRanker(c.term, true, false, { ...options, kind: c.kind })(c.groups).map((e) => e.item)
  expect(rows.map(hitKey).sort()).toEqual(raw.map(hitKey).sort())
  const ideal = dcg(raw.sort((a, b) => b.label - a.label))
  const r = rows.findIndex((t) => t.label === 3) + 1
  return {
    n: ideal ? dcg(rows) / ideal : 0,
    h1: Number(r === 1),
    h5: Number(r > 0 && r <= 5),
    mrr: r && r <= 10 ? 1 / r : 0,
    conflict: rows.slice(0, 5).filter((t) => t.clash).length / 5,
    distinct: new Set(rows.slice(0, 5).map((t) => t.recording)).size
  }
}
function evaluate(cases: Case[], options: RankOptions) {
  const scores = cases.map((c) => measure(c, options))
  const summary = Object.fromEntries(
    (['n', 'h1', 'h5', 'mrr', 'conflict', 'distinct'] as const).map((k) => [
      k,
      round(mean(scores.map((r) => r[k])))
    ])
  )
  return { summary, scores }
}
function paired(diff: number[]) {
  let seed = 117
  const draw = () => diff[(seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) % diff.length]
  const resamples = Array.from({ length: 2000 }, () => mean(diff.map(draw))).sort((a, b) => a - b)
  return [round(resamples[49]), round(resamples[1949])]
}
const output = process.env.LIGHTMUSIC_SEARCH_REPORT === '1'
if (output)
  it('measures first and warm 300-row ranking latency separately', () => {
    const groups = sources.map((source, s) =>
      Array.from({ length: 30 }, (_, i) => ({
        id: String(i),
        source,
        title: i % 3 === 1 ? '街角 (Live)' : '小城之夏 ' + i,
        artist: '甲 / 乙',
        album: '首张' + s,
        duration: 200
      }))
    )
    for (const [name, options] of Object.entries({
      legacy: variants.baseline,
      current: variants.both
    })) {
      const times = Array.from({ length: 111 }, () => {
        const t = performance.now()
        createRanker('街角 甲 现场', true, false, options)(groups)
        return performance.now() - t
      })
      const warm = times.slice(11).sort((a, b) => a - b)
      console.log('300', name, 'first / p50 / p95 ms', [times[0], warm[49], warm[94]].map(round))
    }
  }, 20000)

it('replays disjoint development and held-out queries for every kind', () => {
  for (const [split, from, n] of [
    ['dev', 0, 15],
    ['test', 15, 30]
  ] as const) {
    const cases = searchKinds.flatMap((kind) => Array.from({ length: n }, (_, i) => sample(kind, from + i)))
    const result = Object.fromEntries(
      Object.entries(variants).map(([name, opt]) => [name, evaluate(cases, opt)])
    )
    const { baseline, diversity, both } = result
    const delta = diversity.scores.map((r, i) => r.n - baseline.scores[i].n)
    const interval = paired(delta)
    const enabledInterval = paired(both.scores.map((r, i) => r.n - baseline.scores[i].n))
    if (output) console.log('full delta CI', enabledInterval)
    expect(interval[0]).toBeGreaterThan(0)
    expect(diversity.summary.h1).toBeGreaterThanOrEqual(baseline.summary.h1)
    expect(both.summary.h1).toBeGreaterThanOrEqual(diversity.summary.h1)
    if (output) {
      console.log(
        split,
        Object.fromEntries(Object.entries(result).map(([k, v]) => [k, v.summary])),
        interval
      )
      if (split === 'test') {
        for (const field of ['kind', 'intent', 'provider'] as const) {
          const groups = new Map<string, number[]>()
          cases.forEach((c, i) => {
            const key =
              field === 'provider' ? c.groups.flat().find((t) => t.label === 3)!.source! : c[field]
            const indexes = groups.get(key) ?? []
            indexes.push(i)
            groups.set(key, indexes)
          })
          for (const [key, indexes] of groups) {
            const values = [baseline, diversity, both].map((run) =>
              round(mean(indexes.map((i) => run.scores[i].n)))
            )
            console.log(key, indexes.length, values.join(' / '))
          }
        }
      }
    }
  }
}, 15000)

it('compares diversity and fusion on duplicates, unique releases and uneven provider counts', () => {
  // The requested studio release is exclusive to one site in half of the
  // fixtures. Multiple votes must not displace it on every query.
  const cases: Case[] = Array.from({ length: 30 }, (_, i) => {
    const term = '小城' + i
    const groups = sources.slice(0, 8).map((source, j) => {
      const recording = j > 0 && j < 6 ? '同一发行' : '版本' + j
      const target = i % 2 ? j === 0 : j === 1
      return [
        {
          id: String(j),
          source,
          title: term,
          artist: '甲',
          album: recording,
          duration: 200,
          label: target ? 3 : 2,
          recording
        }
      ]
    })
    return { groups, kind: 'music', term, intent: 'duplicates' }
  })
  const runs = ['ranking', 'diversity', 'k10', 'k60'].map((key) => evaluate(cases, variants[key]))
  expect(runs[1].summary.distinct).toBeGreaterThan(runs[0].summary.distinct)
  expect(runs[1].scores[0].h1).toBe(runs[0].scores[0].h1)
  expect(runs[1].scores[1].h1).toBeGreaterThan(runs[2].scores[1].h1)
  if (output)
    console.log(
      'duplicates',
      runs.map((run) => run.summary)
    )
})
it('separates empty and unavailable targets from ranked hits', () => {
  const rank = createRanker('示例', true, false)
  expect(rank([])).toEqual([])
  const row = { id: 'x', source: 'NC', title: '示例', suggestion: true }
  expect(rank([[row]])[0].scope).toBe(2)
  expect(rank([[{ ...row, suggestion: false, catalogueMatch: true }]])[0].scope).toBe(1)
})

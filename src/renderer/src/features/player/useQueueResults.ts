import { timerLabel } from '../../../../core/sleepClock'
import { useSyncExternalStore, useMemo } from 'react'
import { rowsFor } from './queueRows'
import { active, duration } from '../../../../shared/model'
import { sourceName } from '../../../../shared/catalogue'
import { queueMatcher, parseQueue } from '../commands/commandSyntax'
import type { Shared } from '../../lib/appContract'

export type Tab = 'plan' | 'all' | 'played'
export type QueueReview = 'source' | 'versions' | 'issues'
export type QueueResults = ReturnType<typeof useQueueResults>

const toKeys = (values: string[]) => Array.from(new Set(values))

type Input = Pick<Shared, 's' | 'en'> & {
  query: string
  filter: boolean
  chosen: string[]
  tab: Tab
  review?: QueueReview
  cursor: string
}

// 抽屉和整页共用队列位置键，保留隐藏选区，只允许当前可见行参与命令。
export function useQueueResults({ s, en, query, filter, chosen, tab, review, cursor }: Input) {
  const cn = (a: string, b: string) => (en ? b : a)
  const { queue, tracks, current, prefs, queueView: view } = s
  const mode = prefs.mode
  const video = !!active(s)?.video
  const { all, byKey, totals, subscribe, read, matchText } = rowsFor(s)
  const stats = useSyncExternalStore(subscribe, read)
  const { dup, hasPlays } = stats ?? { dup: 0, hasPlays: false }
  const pins = useMemo(() => new Set(view?.pins), [view?.pins])
  const tails = useMemo(() => new Set(view?.tail), [view?.tail])
  const bad = useMemo(() => new Set([...(stats?.missing ?? []), ...(view?.failed ?? [])]), [stats, view?.failed])
  const liked = useMemo(() => new Set(s.lists.find((l) => l.id === 'liked')?.ids), [s.lists])
  const played = useMemo(
    () => toKeys((view?.played ?? []).slice().reverse()).filter((k) => byKey.has(k)),
    [view?.played, byKey]
  )
  const upcoming = useMemo(() => {
    if (video) return all.slice(all.indexOf(current) + 1).filter((k) => byKey.get(k)?.track?.video)
    return view?.upcoming ?? all.filter((k) => k !== current)
  }, [video, view?.upcoming, all, current, byKey])
  // 仅按需分组，同名不同版本保留原始位置键，预览不合并录音。
  const reviewRows = useMemo(() => {
    if (!review) return
    const grouped = new Map<string, { label: string; keys: string[]; ids: Set<string> }>()
    const labels = new Map<string, string>()
    for (const { key, id } of queue) {
      const track = tracks[id]
      if (!track || (review === 'issues' && !bad.has(key))) continue
      const title = track.title
        .normalize('NFKC')
        .replace(
          /\s*[(（](?:live|remix|现场|伴奏|翻唱|重制|录音室|演唱会|demo|acoustic)[^()]*[)）]\s*$/iu,
          ''
        )
        .trim()
      const label =
        review === 'versions'
          ? title
          : track.source
            ? sourceName(track.source)
            : cn('本地音乐', 'Local music')
      const code = label.toLocaleLowerCase().replace(/\s+/g, ' ')
      const group = grouped.get(code) ?? { label, keys: [] as string[], ids: new Set<string>() }
      group.keys.push(key)
      group.ids.add(id)
      grouped.set(code, group)
    }
    for (const group of grouped.values()) {
      if (review === 'versions' && group.ids.size < 2) continue
      for (const key of group.keys) labels.set(key, group.label)
    }
    return { labels, keys: Array.from(labels.keys()) }
  }, [review, queue, tracks, en, bad])
  const base = reviewRows?.keys ?? (tab === 'played' ? played : tab === 'all' ? all : upcoming)
  // 输入法组词期间沿用已提交查询。
  const needle = query.trim(),
    parsed = useMemo(() => parseQueue(query), [query])
  const matches = useMemo(() => {
    if (!needle || parsed.invalid || parsed.action) return []
    const match = queueMatcher(parsed)
    if (/^#\d+$/.test(parsed.query)) {
      const key = all[Number(parsed.query.slice(1)) - 1]
      const row = byKey.get(key, Number(parsed.query.slice(1)) - 1)
      return row?.track && match(row.track, row.i) && (base === all || base.includes(key)) ? [key] : []
    }
    if (!parsed.artist && !parsed.album && parsed.query) return matchText(base, parsed.query)
    return base.filter((k) => {
      const row = byKey.get(k)
      return row?.track && match(row.track, row.i)
    })
  }, [all, byKey, base, parsed, needle, matchText])
  const hits = useMemo(() => new Set(matches), [matches])
  const titleTerms = useMemo(() => /^#\d+$/.test(parsed.query) ? [] : parsed.query.normalize('NFKC').split(/\s+/), [parsed.query])
  const keys = filter && needle ? matches : base
  const groupAt = useMemo(() => {
    const headings = new Map<number, string>()
    if (!reviewRows && (tab !== 'plan' || video)) return headings
    const label = (k: string) =>
      reviewRows
        ? reviewRows.labels.get(k)!
        : pins.has(k)
          ? cn('手动点播', 'Requests')
          : tails.has(k)
            ? cn('队尾', 'End of queue')
            : mode === 104
              ? prefs.shuffleRoundNoRepeat
                ? cn('本轮随机', 'This shuffle round')
                : cn('本次抽取', 'Next draw')
              : cn('按队列顺序', 'In order')
    if (!reviewRows && !pins.size && !tails.size && keys.length) {
      headings.set(0, label(keys[0]) + ' · ' + keys.length)
      return headings
    }
    for (let i = 0; i < keys.length;) {
      const start = i,
        group = label(keys[i])
      do {
        i++
      } while (i < keys.length && label(keys[i]) === group)
      headings.set(start, group + ' · ' + (i - start))
    }
    return headings
  }, [keys, pins, tails, tab, mode, en, prefs.shuffleRoundNoRepeat, video, reviewRows])
  const exists = byKey
  // 全选已持有不可变的可见顺序快照，保留该快照以免后续筛选或插入悄然选中新行。
  const allPicked = chosen === keys
  const picked = useMemo(() => allPicked
    ? { size: chosen.length, has: (key: string) => chosen.includes(key) }
    : new Set(chosen.filter((k) => exists.has(k))), [allPicked, chosen, exists])
  const selected = useMemo(() => allPicked ? keys :
    picked.size ? keys.filter((k) => picked.has(k)) : [], [allPicked, keys, picked])
  const selectedIds = () => selected.map((k) => byKey.get(k)!.track.id)
  const index = useMemo(() => keys.indexOf(cursor), [keys, cursor])
  const hit = matches.indexOf(cursor)
  const isSearching = !!needle
  const [known, unknown] = useMemo(
    () => stats || (selected.length && selected.length < 4096) ? totals(selected.length ? selected : base) : [0, 0],
    [base, totals, selected, stats]
  )
  const randomOpen = mode === 104 && !prefs.shuffleRoundNoRepeat && !video
  const stop = s.tools?.remainingTracks === 1
  const loop = s.tools?.a != null && s.tools.b != null
  const heard = useMemo(() => {
    const counts = new Map<string, number>()
    for (const key of view?.played ?? []) counts.set(key, (counts.get(key) ?? 0) + 1)
    return counts
  }, [view?.played])
  const strategy = loop
    ? cn('A–B 循环中', 'A–B loop')
    : s.tools?.sleepId
      ? timerLabel(s.tools, en, Date.now(), true) + (s.tools.quitAfter ? cn(' · 退出轻音', ' · Quit') : '')
      : video
        ? ({
            next: cn('连续观看', 'Play next video'),
            repeat: cn('视频循环', 'Repeat video'),
            stop: cn('播完停止', 'Stop after video')
          }[prefs.videoMode] ?? '')
        : view?.retire
          ? cn('播完移出', 'Remove after playing')
          : view?.once
            ? cn('本次接着播', 'Continue once')
            : mode === 100
              ? cn('本曲结束后停止', 'Play once')
              : mode === 101
                ? cn('单曲循环中', 'Repeat one')
                : !upcoming.length && mode === 102
                  ? cn('播完停止', 'End of queue')
                  : !upcoming.length && all.length
                    ? cn('下一轮', 'Next round')
                    : cn('正在播放', 'Now playing')
  const nextKey = video ? upcoming[0] : view?.next
  const next = nextKey && byKey.get(nextKey)?.track
  const time = !stats && (!selected.length || selected.length >= 4096) ? '…' :
    (unknown ? cn('至少 ', '≥ ') : '') +
    (known ? duration(known) : '0:00') +
    (unknown ? ' · ' + unknown + cn(' 首待定', ' unknown') : '')
  const other = picked.size - selected.length
  return {
    all, byKey, stats, dup, hasPlays, pins, tails, bad, liked, upcoming,
    base, needle, matches, hits, titleTerms, keys, groupAt, picked, allPicked, selected,
    selectedIds, index, hit, isSearching, randomOpen, stop, loop, heard,
    strategy, next, nextKey, time, other
  }
}

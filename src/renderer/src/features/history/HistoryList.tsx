import {
  useImperativeHandle,
  type Ref,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent
} from 'react'
import { defaultRangeExtractor, useVirtualizer } from '@tanstack/react-virtual'
import { ChevronRight, Ellipsis, AudioLines, Info, Play } from 'lucide-react'
import { active, type State } from '../../../../shared/model'
import { isoDay, localDay } from '../../../../core/listeningRange'
import { Icon } from '../../ui/Controls'
import {
  displayMs,
  historyLines,
  type HistoryRow,
  type HistoryFilter,
  type HistoryIndex
} from '../../../../core/historyView'
import { completion, statusOf, type HistoryEvent as Row } from '../../../../shared/playHistory'
import { ListCheckbox } from '../../ui/ListCheckbox'
import { labels } from './HistoryFilters'
import { sourceName } from './useHistory'
import { clock, amount, timestamp, Art } from './HistoryDetail'
import type { HistoryMemory, Menu } from './HistoryPage'

const dayOfLocal = (ms: number) => isoDay(localDay(new Date(ms)))

export const rowKey = (row: Row, view: HistoryFilter['view']) => (view === 'timeline' ? row.key : row.id)
export function HistoryList({
  locate,
  reduced,
  reportGroup,
  s,
  en,
  rows,
  f,
  data,
  today,
  picked,
  pick,
  inspected,
  inspect,
  play,
  menu,
  memory,
  gather,
  available,
  reset
}: {
  locate: Ref<(key: string) => void>
  reduced: boolean
  reportGroup: (rows: HistoryRow[], title: string, key: string) => void
  s: State
  en: boolean
  rows: HistoryRow[]
  f: HistoryFilter
  data: HistoryIndex
  today: number
  picked: Set<string>
  pick: (keys: Set<string>) => void
  inspected?: string
  inspect: (r: Row) => void
  play: (r: Row) => void
  menu: (m: Menu) => void
  memory: HistoryMemory
  gather: boolean
  available: (r: Row) => boolean
  reset: number
}) {
  const t = (a: string, b: string) => (en ? b : a),
    l = labels(en)
  const timeline = f.view === 'timeline',
    resume = f.view === 'resume'
  const [folded, fold] = useState(() => memory.folded ?? new Set<string>())
  const previousReset = useRef(reset)
  useLayoutEffect(() => {
    if (previousReset.current !== reset) {
      fold(new Set())
      previousReset.current = reset
    }
  }, [reset])
  const lines = useMemo(
    () =>
      historyLines(rows, timeline, folded, gather, f.sessions ? data.sessionKeys : undefined, data.ordinal),
    [rows, timeline, folded, gather, f.sessions, data.sessionKeys, data.ordinal]
  )
  const scroll = useRef<HTMLDivElement>(null),
    last = useRef<string | undefined>(undefined),
    sticky = useRef(-1)
  const heads = useMemo(() => lines.flatMap((r, i) => (r.day !== undefined ? [i] : [])), [lines])
  const v = useVirtualizer({
    count: lines.length,
    getScrollElement: () => scroll.current,
    estimateSize: (i) => (lines[i].day !== undefined ? 43 : 64),
    overscan: 5,
    initialOffset: memory.top,
    getItemKey: useCallback(
      (i: number) => (lines[i].day !== undefined ? lines[i].key : 'r:' + rowKey(lines[i].rows[0], f.view)),
      [lines, f.view]
    ),
    scrollPaddingStart: 45,
    scrollPaddingEnd: 110,
    rangeExtractor: (range) => {
      const start = heads.findLast((i) => i <= range.startIndex) ?? -1
      sticky.current = start
      const visible = defaultRangeExtractor(range)
      return start < 0 || visible.includes(start) ? visible : [start, ...visible]
    }
  })
  const anchor = useRef<{ lines: typeof lines; reset: number; top: number } | undefined>(undefined)
  useLayoutEffect(() => {
    const prior = anchor.current
    if (!scroll.current) return
    const el = scroll.current
    if (prior && reset !== prior.reset) el.scrollTop = 0
    else if (prior && prior.lines !== lines && prior.top > 65) {
      let offset = 0
      const row = prior.lines.find((r) => {
        offset += r.day !== undefined ? 43 : 64
        return offset > prior.top + 44 && r.day === undefined
      })
      if (row) {
        const key = rowKey(row.rows[0], f.view)
        let next = 0
        const found = lines.some((r) => {
          next += r.day !== undefined ? 43 : 64
          return r.day === undefined && rowKey(r.rows[0], f.view) === key
        })
        if (found && next !== offset) el.scrollTop = prior.top + next - offset
      }
    }
    anchor.current = { lines, reset, top: el.scrollTop }
  }, [lines, reset, f.view])
  // Unfold only the matching day/session before focusing the virtual row.
  const [target, seek] = useState<string>()
  useImperativeHandle(locate, () => (key) => {
    const closed = lines.find(
      (line) => line.day !== undefined && folded.has(line.key) && line.rows.some((row) => row.key === key)
    )
    if (closed) toggle(closed.key)
    seek(key)
  })
  useLayoutEffect(() => {
    if (!target) return
    const index = lines.findIndex((line) => line.day === undefined && line.rows[0].key === target)
    if (index === -1) {
      seek(undefined)
      return
    }
    v.scrollToIndex(index, { align: 'center' })
    const frame = requestAnimationFrame(() => {
      scroll.current
        ?.querySelector<HTMLElement>('[data-line="' + index + '"]')
        ?.focus({ preventScroll: true })
      seek(undefined)
    })
    return () => cancelAnimationFrame(frame)
  }, [target, lines, v])
  // Measure only mounted rows on an explicit fold, never on scroll or a playback tick.
  const positions = useRef<Map<HTMLElement, number> | undefined>(undefined)
  const visibleRows = () =>
    Array.from(
      scroll.current?.querySelectorAll<HTMLElement>('.hist-row,.hist-day:not([data-sticky=true])') ?? []
    )
  useLayoutEffect(() => {
    const before = positions.current
    positions.current = undefined
    if (!before || reduced) return
    const moves = visibleRows().map((el) => ({
      el,
      from: before.get(el),
      top: el.getBoundingClientRect().top
    }))
    const animations: Animation[] = []
    for (const { el, from, top } of moves) {
      const dy = from === undefined ? -8 : Math.max(-48, Math.min(48, from - top))
      if (!dy) continue
      animations.push(
        el.animate(
          [
            { transform: 'translateY(' + dy + 'px)', opacity: from === undefined ? 0 : 0.7 },
            { transform: 'none', opacity: 1 }
          ],
          { duration: 220, easing: 'cubic-bezier(.2,.75,.2,1)' }
        )
      )
    }
    return () => animations.forEach((a) => a.cancel())
  }, [folded, reduced])
  function toggle(key: string) {
    if (!reduced)
      positions.current = new Map(visibleRows().map((el) => [el, el.getBoundingClientRect().top]))
    const next = new Set(folded)
    if (!next.delete(key)) next.add(key)
    memory.folded = next
    fold(next)
  }
  const key = (r: Row) => rowKey(r, f.view)
  function select(row: Row, shift: boolean, add: boolean) {
    const next = add || shift ? new Set(picked) : new Set<string>()
    const from = last.current !== undefined ? rows.findIndex((e) => key(e) === last.current) : -1
    if (shift && from >= 0) {
      const i = rows.indexOf(row)
      for (const r of rows.slice(Math.min(i, from), Math.max(i, from) + 1)) next.add(key(r))
    } else {
      if (!add || !next.delete(key(row))) next.add(key(row))
      last.current = key(row)
    }
    pick(next)
  }
  function navigate(e: KeyboardEvent<HTMLDivElement>, row: Row, i: number) {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter') play(row)
    else if (e.key === ' ') select(row, e.shiftKey, true)
    else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))
      menu({ anchor: e.currentTarget, row })
    else if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
      const dir = e.key === 'ArrowUp' || e.key === 'End' ? -1 : 1
      let target = e.key === 'Home' ? 0 : e.key === 'End' ? lines.length - 1 : i + dir
      while (lines[target]?.day !== undefined) target += dir
      if (lines[target]) {
        if (e.shiftKey) select(lines[target].rows[0], true, true)
        v.scrollToIndex(target, { align: 'auto' })
        requestAnimationFrame(() =>
          scroll.current
            ?.querySelector<HTMLElement>('[data-line="' + target + '"]')
            ?.focus({ preventScroll: true })
        )
      }
    } else return
    e.preventDefault()
    e.stopPropagation()
  }
  const now = active(s)?.id
  return (
    <div
      className="hist-scroll"
      ref={scroll}
      onScroll={(e) => {
        memory.top = e.currentTarget.scrollTop
        if (anchor.current) anchor.current.top = memory.top
      }}
    >
      <div className="hist-lines" key={f.view} style={{ height: v.getTotalSize() }}>
        {v.getVirtualItems().map((item) => {
          const line = lines[item.index],
            e = line.rows[0],
            day = line.day
          const style = { height: item.size, top: item.index === sticky.current ? 0 : item.start }
          if (day !== undefined) {
            const start = line.rows.at(-1)!
            const time = (ms: number) => new Date(ms).toTimeString().slice(0, 5)
            const title = line.session
              ? timestamp(start, today, en) +
                ' – ' +
                (dayOfLocal(start.started) === dayOfLocal(e.updated) ? '' : dayOfLocal(e.updated) + ' ') +
                time(e.updated)
              : day < 0
                ? l.early
                : day === today
                  ? t('今天', 'Today')
                  : day === today - 1
                    ? t('昨天', 'Yesterday')
                    : isoDay(day)
            return (
              <div
                className="hist-day"
                key={item.key}
                data-sticky={item.index === sticky.current}
                style={style}
              >
                <button onClick={() => toggle(line.key)} aria-expanded={!folded.has(line.key)}>
                  <ChevronRight size={15} />
                  <span>{title}</span>
                  <small>
                    {line.rows.length + t(' 条', line.rows.length === 1 ? ' play' : ' plays')}
                    {day >= 0 ? ' · ' + amount(line.ms || 0, en) : ''}
                  </small>
                </button>
                {line.credited && (
                  <button
                    className="hist-group-report"
                    data-group={line.key}
                    aria-label={title + ' · ' + t('分组报告', 'Group report')}
                    data-tip={t('查看这组播放的报告', 'Report for this group')}
                    onClick={() => reportGroup(line.rows, title, line.key)}
                  >
                    <Icon name="historyReport" size={16} />
                  </button>
                )}
                <button
                  onClick={(ev) => menu({ anchor: ev.currentTarget, group: line.rows })}
                  aria-label={title + ' · ' + t('更多操作', 'More actions')}
                >
                  <Ellipsis size={17} />
                </button>
              </div>
            )
          }
          const track = s.tracks[e.id],
            stats = data.stats.get(e.id),
            on = now === e.id && (!timeline || e.end === 'active')
          const status =
            e.end === 'active' && !s.playing
              ? t('已暂停', 'Paused')
              : e.started
                ? l[statusOf(e, s.prefs.historySkip)]
                : l.early
          const can = available(e),
            chosen = picked.has(key(e)),
            group = line.group
          const progress = resume ? e.position / e.duration : completion(e)
          const name = e.title || track?.title || t('未知曲目', 'Unknown track')
          return (
            <div
              key={item.key}
              style={style}
              data-line={item.index}
              data-picked={chosen}
              data-inspected={inspected === e.key}
              data-current={on}
              className="hist-row"
              tabIndex={0}
              onKeyDown={(ev) => navigate(ev, e, item.index)}
              onClick={(ev) => {
                ev.currentTarget.focus({ preventScroll: true })
                select(e, ev.shiftKey, ev.ctrlKey || ev.metaKey)
              }}
              onDoubleClick={() => play(e)}
              onContextMenu={(ev) => {
                ev.preventDefault()
                ev.currentTarget.focus({ preventScroll: true })
                menu({ anchor: { x: ev.clientX, y: ev.clientY }, row: e })
              }}
            >
              <ListCheckbox
                title={t('选择', 'Select') + ' ' + name}
                checked={chosen}
                toggle={(_, shift) => select(e, shift, true)}
              />
              <button
                className="hist-cover"
                aria-label={
                  (can
                    ? resume
                      ? t('继续播放', 'Resume')
                      : t('播放', 'Play')
                    : t('查找版本', 'Find version')) +
                  ' · ' +
                  name
                }
                onClick={(ev) => {
                  ev.stopPropagation()
                  play(e)
                }}
                onDoubleClick={(ev) => ev.stopPropagation()}
              >
                <Art track={track} />
                <span className="hist-hover">
                  {on && s.playing ? <AudioLines size={16} /> : <Play size={15} />}
                </span>
              </button>
              <div className="hist-song">
                <b title={name}>{name}</b>
                <small>
                  {[
                    e.artist || t('未知艺术家', 'Unknown artist'),
                    e.album || sourceName(e.source, en)
                  ].join(' · ')}
                </small>
              </div>
              {group && (
                <button
                  className="hist-group"
                  aria-expanded={folded.has(group)}
                  onClick={(ev) => {
                    ev.stopPropagation()
                    toggle(group)
                  }}
                >
                  ×{line.rows.length}
                  <ChevronRight size={12} />
                </button>
              )}
              <div className="hist-origin">
                <span>{sourceName(e.source, en)}</span>
                <small>{e.origin || e.quality || '—'}</small>
              </div>
              <div className="hist-stat">
                <span>
                  {!can
                    ? t('不可用', 'Unavailable')
                    : resume
                      ? clock(e.position) + ' / ' + clock(e.duration)
                      : timeline
                        ? e.started
                          ? status
                          : '—'
                        : stats
                          ? stats.count + t(' 次', stats.count === 1 ? ' play' : ' plays')
                          : '—'}
                </span>
                {resume ? (
                  <i>
                    <i style={{ width: Math.min(100, progress * 100) + '%' }} />
                  </i>
                ) : (
                  <small
                    data-tip={
                      e.contribution !== undefined
                        ? t('计入当前报告的时间', 'Credited in this report')
                        : undefined
                    }
                  >
                    {e.started ? amount(timeline ? displayMs(e) : stats?.ms || 0, en) : '—'}
                  </small>
                )}
              </div>
              <div className="hist-date">
                <span>{timestamp(e, today, en)}</span>
                {!!e.started && !timeline && !resume && <small>{status}</small>}
                {!!e.started && timeline && <small>{e.quality || '—'}</small>}
              </div>
              <button
                aria-label={t('收听详情', 'Play details') + ' · ' + name}
                className="hist-inspect"
                onClick={(ev) => {
                  ev.stopPropagation()
                  inspect(e)
                }}
                onDoubleClick={(ev) => ev.stopPropagation()}
              >
                <Info size={16} />
              </button>
              <button
                aria-label={t('更多操作', 'More actions') + ' · ' + name}
                onClick={(ev) => {
                  ev.stopPropagation()
                  menu({ anchor: ev.currentTarget, row: e })
                }}
                onDoubleClick={(ev) => ev.stopPropagation()}
              >
                <Ellipsis size={18} />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

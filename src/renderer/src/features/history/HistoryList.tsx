import { useMemo, type Ref, type KeyboardEvent } from 'react'
import { useHistoryViewport } from './useHistoryViewport'
import { rowKey, type Menu } from './useHistoryActions'
import { ChevronRight, ChevronDown, AudioLines } from 'lucide-react'
import { active, type State } from '../../../../shared/model'
import { isoDay, localDay } from '../../../../core/listeningRange'
import { Icon } from '../../ui/Controls'
import {
  displayMs,
  type HistoryRow,
  type HistoryFilter,
  type HistoryIndex
} from '../../../../core/historyView'
import { completion, statusOf, type HistoryEvent as Row } from '../../../../shared/playHistory'
import { HistorySelection } from '../../../../core/historySelection'
import { ListCheckbox } from '../../ui/ListCheckbox'
import { captureRowClick, isRowContent, isRowDoubleClick } from '../../ui/rowActions'
import { blockedShortcut } from '../../../../shared/keys'
import { labels } from './HistoryFilters'
import { sourceName } from './useHistory'
import { clock, amount, timestamp, Art } from './HistoryDetail'
import { savedCredits, type VisitCredit } from '../../../../shared/trackCredits'
import { TrackLinks } from '../tracks/TrackLinks'
import type { HistoryMemory } from './useHistoryMemory'
import { itemMenuEvents, menuTrigger } from '../../ui/useItemMenu'
import { HistoryWindow } from './HistoryWindow'

const dayOfLocal = (ms: number) => isoDay(localDay(new Date(ms)))

export { rowKey }
export function HistoryList({
  details,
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
  menuAnchor,
  memory,
  gather,
  available,
  reset
}: {
  locate: Ref<(key: string) => void>
  details: VisitCredit
  reduced: boolean
  reportGroup: (rows: HistoryRow[], title: string, key: string) => void
  s: State
  en: boolean
  rows: HistoryRow[]
  f: HistoryFilter
  data: HistoryIndex
  today: number
  picked: HistorySelection
  pick: (keys: HistorySelection) => void
  inspected?: string
  inspect: (r: Row) => void
  play: (r: Row) => void
  menu: (m?: Menu) => void
  menuAnchor?: Menu['anchor']
  memory: HistoryMemory
  gather: boolean
  available: (r: Row) => boolean
  reset: number
}) {
  const t = (a: string, b: string) => (en ? b : a),
    l = labels(en)
  const timeline = f.view === 'timeline',
    resume = f.view === 'resume'
  const now = active(s)?.id
  const { folded, lines, scroll, last, focusTarget, focusWhenMounted, layout, months, scrollTo, toggle } =
    useHistoryViewport({ rows, f, data, memory, reset, gather, repeatMinutes: s.prefs.historyRepeatMinutes,
      reduced, now, locate })
  // 按已渲染分组缓存选中数，连续会话可能跨越全部记录。
  const groupCount = useMemo(() => {
    const selected = new WeakMap<Row[], number>()
    return (group: Row[]) => {
      if (!picked.size) return 0
      const cached = selected.get(group)
      if (cached !== undefined) return cached
      const count = group.reduce((n, row) => n + Number(picked.has(row.key)), 0)
      selected.set(group, count)
      return count
    }
  }, [picked])
  const key = (r: Row) => rowKey(r, f.view)
  function more(target: Pick<Menu, 'group' | 'row'>, id: string) {
    const expanded = menuAnchor instanceof HTMLElement && menuAnchor.dataset.historyMenu === id
    return {
      'data-history-menu': id,
      ...menuTrigger(expanded, (button) => menu({ anchor: button, ...target }), () => menu())
    }
  }
  function select(row: Row, shift: boolean, add: boolean) {
    const from = shift && last.current !== undefined ? rows.findIndex((e) => key(e) === last.current) : -1
    if (from >= 0) {
      const i = rows.indexOf(row)
      const range = rows.slice(Math.min(i, from), Math.max(i, from) + 1).map(key)
      pick(add ? picked.with(range, true) : HistorySelection.of(range))
    } else {
      const id = key(row)
      pick(add ? picked.with([id], !picked.has(id)) : HistorySelection.of([id]))
      last.current = id
    }
  }
  function navigate(e: KeyboardEvent<HTMLDivElement>, row: Row, i: number) {
    if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey || blockedShortcut(e.nativeEvent)) return
    if (e.key === 'Enter' && !e.repeat) play(row)
    else if (e.key === ' ') {
      if (!e.repeat) select(row, e.shiftKey, !e.shiftKey)
    }
    else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))
      menu({ anchor: e.currentTarget, row })
    else if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
      const dir = e.key === 'ArrowUp' || e.key === 'End' ? -1 : 1
      let target = e.key === 'Home' ? 0 : e.key === 'End' ? lines.length - 1 : i + dir
      while (lines[target]?.day !== undefined) target += dir
      if (lines[target]) {
        if (e.shiftKey) {
          if (!picked.size || last.current === undefined) last.current = key(row)
          select(lines[target].rows[0], true, false)
        } else last.current = key(lines[target].rows[0])
        scrollTo(target)
        focusWhenMounted('[data-line="' + target + '"]')
      }
    } else return
    e.preventDefault()
    e.stopPropagation()
  }
  return (
    <HistoryWindow
      en={en}
      scroll={scroll}
      focusTarget={focusTarget}
      layout={layout}
      memory={memory}
      view={f.view}
      identity={(i) =>
        lines[i].day !== undefined ? lines[i].key : 'r:' + rowKey(lines[i].rows[0], f.view)
      }
      draw={(item) => {
        const line = lines[item.index],
          e = line.rows[0],
          day = line.day
        const style = { height: item.size, top: item.sticky ? 0 : item.start }
        if (day !== undefined) {
          const start = line.rows.at(-1)!
          const checked = groupCount(line.rows)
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
              className="hist-day" data-heading={item.index} data-sticky={item.sticky} style={style}
              {...itemMenuEvents((anchor) => menu({ anchor, group: line.rows }))}
            >
              <ListCheckbox
                title={t('选择整组', 'Select group') + ' · ' + title}
                checked={checked === line.rows.length}
                mixed={checked > 0 && checked !== line.rows.length}
                toggle={(on) => {
                  pick(
                    picked.with(
                      line.rows.map((r) => r.key),
                      on
                    )
                  )
                  last.current = line.rows[0].key
                }}
              />
              <button className="hist-day-toggle" onClick={() => toggle(line.key)} aria-expanded={!folded.has(line.key)}>
                <ChevronRight size={15} />
                <span>{title}</span>
                <small>
                  {checked > 0 ? checked + ' / ' : ''}
                  {line.rows.length + t(' 条', line.rows.length === 1 ? ' play' : ' plays')}
                  {day >= 0 ? ' · ' + amount(line.ms || 0, en) : ''}
                </small>
              </button>
              {item.sticky && months.length > 1 && (
                <label className="hist-jump">
                  {t('跳至月份', 'Jump to month')}
                  <ChevronDown size={13} />
                  <select
                    aria-label={t('跳至月份', 'Jump to month')}
                    value=""
                    onChange={(ev) => {
                      if (!scroll.current || !ev.target.value) return
                      const index = Number(ev.target.value)
                      scroll.current.scrollTop = layout.offsets[index] + (index ? 1 : 0)
                      focusWhenMounted('[data-heading="' + index + '"] .hist-day-toggle')
                    }}
                  >
                    <option value="" disabled>
                      {t('跳至月份', 'Jump to month')}
                    </option>
                    {months.map(([label, index]) => (
                      <option key={label} value={index}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {line.credited && (
                <button
                  className="hist-group-report"
                  data-group={line.key}
                  aria-label={title + ' · ' + t('分组报告', 'Group report')}
                  data-tip={t('查看这组播放的报告', 'Report for this group')}
                  onClick={() => reportGroup(line.rows, title, line.key)}
                >
                  <Icon name="groupReport" size={16} />
                </button>
              )}
              <button
                {...more({ group: line.rows }, 'group:' + line.key)}
                aria-label={title + ' · ' + t('更多操作', 'More actions')}
              >
                <Icon name="groupActions" size={17} />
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
        const scope = !e.source ? '' : e.accountKind === 'current' ? t('当前账号', 'Current account') :
          e.accountKind === 'offline' ? t('音源未启用', 'Source disabled') :
            e.accountKind === 'guest' ? t('未登录', 'Signed out') : t('本机旧记录', 'Older device record')
        const origin = [scope, e.origin || e.quality].filter(Boolean).join(' · ') || '—'
        const recording = savedCredits(e, track)
        return (
          <div
            style={style}
            data-line={item.index}
            data-picked={chosen}
            data-inspected={inspected === e.key}
            data-current={on}
            className="hist-row"
            tabIndex={0}
            onKeyDown={(ev) => navigate(ev, e, item.index)}
            onClick={(ev) => {
              if (!isRowContent(ev)) return
              ev.currentTarget.focus({ preventScroll: true })
              select(e, ev.shiftKey, ev.ctrlKey || ev.metaKey)
            }}
            onClickCapture={(ev) => captureRowClick(ev, e.key)}
            onDoubleClick={(ev) => {
              if (isRowDoubleClick(ev, e.key)) play(e)
            }}
            onContextMenu={(ev) => {
              ev.preventDefault()
              ev.currentTarget.focus({ preventScroll: true })
              menu({ anchor: { x: ev.clientX, y: ev.clientY, origin: ev.currentTarget }, row: e })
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
                if (ev.detail < 2) play(e)
              }}
            >
              <Art track={track} eventKey={e.key} />
              <span className="hist-hover">
                {!can ? (
                  <Icon name="findTrack" size={17} />
                ) : on && s.playing ? (
                  <AudioLines size={16} />
                ) : (
                  <Icon name={resume ? 'resumeTrack' : 'playSolid'} size={17} />
                )}
              </span>
            </button>
            <div className="hist-song">
              <b data-tip={name}>{name}</b>
              <small className="credit-line">
                {!recording.artist && t('未知艺术家 · ', 'Unknown artist · ')}
                <TrackLinks track={recording} en={en} compact navigate={details} />
                {(!recording.album || (recording.video && recording.album === 'MV')) &&
                  (recording.artist ? ' · ' : '') + sourceName(e.source, en)}
              </small>
            </div>
            {group && (
              <button
                className="hist-group"
                aria-expanded={folded.has(group)}
                onClick={() => toggle(group)}
              >
                ×{line.rows.length}
                <ChevronRight size={12} />
              </button>
            )}
            <div className="hist-origin">
              <span>{sourceName(e.source, en)}</span>
              <small data-tip={origin}>{origin}</small>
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
              onClick={() => inspect(e)}
            >
              <Icon name="historyInfo" size={16} />
            </button>
            <button
              aria-label={t('更多操作', 'More actions') + ' · ' + name}
              {...more({ row: e }, 'row:' + key(e))}
            >
              <Icon name="historyActions" size={18} />
            </button>
          </div>
        )
      }}
    />
  )
}

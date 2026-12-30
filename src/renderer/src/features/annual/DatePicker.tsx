import { useDatePickerLayout } from './useDatePickerLayout'
import { Icon } from '../../ui/Controls'
import { FieldClear } from '../../ui/Inputs'
import { useId, useState, type KeyboardEvent, type RefObject } from 'react'
import {
  ArrowRight,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  PencilLine
} from 'lucide-react'
import {
  bounds,
  calendarDays,
  dayDate,
  isoDay,
  lastDay,
  localDay,
  parseDay,
  shiftMonth,
  type Query
} from '../../../../core/listeningRange'
import { compositionKey } from '../../../../shared/keys'
import { spanLabel } from './reportLabels'
import './datePicker.css'
import {
  type Period,
  type View,
  yearOf,
  monthStart,
  dateAt,
  limit,
  isInside,
  monthName,
  monthCaption,
  gridStart,
  calendarTarget,
  pageMonths,
  tileMonths,
  rangeDraft,
  pickDate
} from './calendarGrid'
export { periodCaption } from './calendarGrid'
type Props = {
  query: Period
  years: number[]
  en: boolean
  trigger: RefObject<HTMLButtonElement | null>
  apply: (value: Query) => void
  close: () => void
}

export function DatePicker({ query: q, years, en, trigger, apply, close }: Props) {
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const custom = q.kind === 'custom'
  const today = localDay()
  const range = bounds(q)
  const initial: View = custom || q.kind === 'week' ? 'day' : q.kind
  const [view, setView] = useState(initial)
  const [cursor, setCursor] = useState(q.day)
  const [leftMonth, setLeftMonth] = useState(() => monthStart(q.day))
  const { ref, focusGrid, wide, hover, point } = useDatePickerLayout(trigger)
  const dateId = useId()
  const [draft, setDraft] = useState(() => rangeDraft(range.start, range.end))
  const { start: from, end: to, edge } = draft
  const [typed, edit] = useState<string>()
  const typedDay = typed === undefined ? undefined : parseDay(q.kind === 'month' ? typed + '-01' : typed)
  const canType = q.kind === 'day' || q.kind === 'week' || q.kind === 'month'
  const two = custom && wide && view === 'day'
  const start = parseDay(from)
  const end = parseDay(to)
  const valid = start !== undefined && end !== undefined && end >= start
  const waiting = start !== undefined && !to && edge === 'end'
  const selected = valid ? { start, end } : start !== undefined ? { start, end: start } : undefined
  const preview =
    hover === undefined
      ? undefined
      : q.kind === 'week'
        ? bounds({ kind: 'week', day: hover })
        : custom && edge === 'end' && start !== undefined
          ? { start: Math.min(start, hover), end: Math.max(start, hover) }
          : undefined
  const stride = pageMonths(view)
  const current = t('回到当前', 'Current period')
  const maxPage = two ? shiftMonth(monthStart(lastDay), -1) : monthStart(lastDay)
  // 第二个月收起后在剩余网格保留焦点日期。
  const origin = two ? Math.min(leftMonth, maxPage) : gridStart(view, cursor)
  const painted = two ? [origin, shiftMonth(origin, 1)] : [origin]
  const recent = years.filter((y) => y !== yearOf(today))

  function go(day: number, next: View = view, focus = true) {
    const d = limit(day)
    point(undefined)
    edit(undefined)
    focusGrid.current = focus
    setCursor(d)
    setView(next)
    if (next === 'day') {
      if (!two || d < origin) setLeftMonth(monthStart(d))
      else if (d >= shiftMonth(origin, 2)) setLeftMonth(shiftMonth(monthStart(d), -1))
    }
  }
  function flip(direction: number) {
    const target = shiftMonth(origin, direction * stride)
    point(undefined)
    edit(undefined)
    if (view === 'day') setLeftMonth(target)
    setCursor(limit(shiftMonth(cursor, direction * stride)))
  }
  function choose(day: number) {
    if (view !== initial) {
      go(day, view === 'year' && initial !== 'quarter' ? 'month' : initial)
    } else if (custom) {
      setDraft(pickDate(draft, day))
      go(day)
    } else apply({ kind: q.kind, day })
  }
  function shortcut(n: number) {
    const first = Math.max(0, today - n + 1)
    setDraft(rangeDraft(first, today))
    go(today, 'day', false)
    if (wide) setLeftMonth(Math.max(0, shiftMonth(monthStart(today), -1)))
  }
  function move(e: KeyboardEvent<HTMLButtonElement>, day: number, index: number) {
    if (compositionKey(e.nativeEvent)) return
    const target = calendarTarget(view, day, index, e.key, e.shiftKey)
    if (target === undefined) return
    e.preventDefault()
    go(target)
    if (view === 'day') point(target)
  }

  function field(which: 'start' | 'end') {
    const first = which === 'start'
    const value = draft[which]
    const update = (text: string) => setDraft(current => ({ ...current, [which]: text }))
    const name = first ? t('开始日期', 'Start date') : t('结束日期', 'End date')
    return (
      <div className="date-field" data-active={edge === which}>
        <label htmlFor={dateId + which}>{name}</label>
        <input
          id={dateId + which}
          type="text"
          aria-label={name}
          autoComplete="off"
          maxLength={10}
          placeholder="YYYY-MM-DD"
          value={value}
          aria-invalid={first ? start === undefined : !waiting && !valid}
          onFocus={(e) => {
            e.currentTarget.select()
            setDraft(current => ({ ...current, edge: which }))
            go(parseDay(value) ?? cursor, 'day', false)
          }}
          onChange={(e) => {
            const text = e.currentTarget.value
            update(text)
            const d = parseDay(text)
            if (d !== undefined) go(d, 'day', false)
          }}
        />
        <FieldClear
          visible={!!value}
          label={first ? t('清空起始日', 'Clear start') : t('清空截止日', 'Clear end')}
          onClear={() => update('')}
        />
      </div>
    )
  }
  function days(month: number) {
    const daysOfWeek = en
      ? ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
      : ['一', '二', '三', '四', '五', '六', '日']
    return (
      <div key={month} className="date-month">
        <div className="date-weekdays" aria-hidden="true">
          {daysOfWeek.map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
        <div
          className="date-cells"
          role="group"
          aria-label={monthCaption(month, en)}
          onPointerLeave={() => point(undefined)}
        >
          {calendarDays(month).map((day, i) => {
            const outside = monthStart(day) !== month
            if (day < 0 || day > lastDay || (two && outside)) return <span key={day} />
            const band = preview ?? selected
            const inside = isInside(day, band)
            const marker = inside && (band?.start === day || band?.end === day)
            return (
              <button
                type="button"
                key={day}
                data-cell={isoDay(day)}
                tabIndex={cursor === day && !outside ? 0 : -1}
                aria-label={isoDay(day)}
                aria-current={day === today ? 'date' : undefined}
                aria-pressed={isInside(day, selected)}
                data-muted={outside || undefined}
                data-band={inside || undefined}
                data-start={band?.start === day || undefined}
                data-end={band?.end === day || undefined}
                data-marker={marker || undefined}
                data-preview={(!!preview && inside) || undefined}
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'touch' && (q.kind === 'week' || (custom && edge === 'end')))
                    point(day)
                }}
                onKeyDown={(e) => move(e, day, i)}
                onClick={() => choose(day)}
              >
                <span>{dayDate(day).getUTCDate()}</span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }
  function tiles(kind: Exclude<View, 'day'>) {
    const n = kind === 'quarter' ? 4 : 12
    const step = tileMonths(kind)
    return (
      <div className="date-tiles" role="group" aria-label={caption}>
        {Array.from({ length: n }, (_, i) => {
          const day = shiftMonth(origin, i * step)
          if (day > lastDay) return <span key={day} />
          const period = bounds({ kind, day })
          const name =
            kind === 'year' ? String(yearOf(day)) : kind === 'quarter' ? 'Q' + (i + 1) : monthName(i, en)
          const inRange = start !== undefined && period.end >= start && period.start <= (end ?? start)
          return (
            <button
              type="button"
              key={day}
              data-cell={name}
              tabIndex={isInside(cursor, period) ? 0 : -1}
              aria-current={isInside(today, period) ? 'date' : undefined}
              aria-pressed={inRange}
              onClick={() => choose(day)}
              onKeyDown={(e) => move(e, day, i)}
            >
              {name}
              {kind === 'quarter' && (
                <small>
                  {monthName(i * 3, en)} – {monthName(i * 3 + 2, en)}
                </small>
              )}
            </button>
          )
        })}
      </div>
    )
  }
  const caption =
    view === 'year'
      ? yearOf(origin) + ' – ' + Math.min(yearOf(lastDay), yearOf(origin) + 11)
      : yearOf(origin) + (en ? '' : ' 年')
  const headings = view === 'day' ? painted.map((d) => monthCaption(d, en)) : [caption]
  const label = custom ? t('自定义日期', 'Custom dates') : t('选择日期', 'Choose date')
  return (
    <dialog
      className="date-picker"
      ref={ref}
      data-view={view}
      data-wide={two}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape' && !compositionKey(e.nativeEvent)) {
          e.preventDefault()
          close()
        }
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (custom && valid) apply({ kind: 'custom', day: start, end })
          else if (canType && typedDay !== undefined) apply({ kind: q.kind, day: typedDay })
        }}
      >
        {custom && (
          <>
            <div className="date-inputs">
              {field('start')}
              <ArrowRight aria-hidden="true" />
              {field('end')}
            </div>
            <div className="date-presets">
              {[7, 30, 90].map((n) => (
                <button
                  type="button"
                  key={n}
                  aria-pressed={start === today - n + 1 && end === today}
                  onClick={() => shortcut(n)}
                >
                  {en ? 'Last ' + n + ' days' : '近 ' + n + ' 天'}
                </button>
              ))}
            </div>
          </>
        )}
        <div className="date-header" aria-live="polite">
          <button
            type="button"
            disabled={origin === 0}
            aria-label={t('向前翻页', 'Previous page')}
            onClick={() => flip(-1)}
          >
            <ChevronLeft />
          </button>
          {headings.map((title, i) =>
            view === 'year' ? (
              <strong key={title}>{title}</strong>
            ) : (
              <button
                type="button"
                key={title}
                className="date-level"
                onClick={() => go(painted[i], view === 'day' ? 'month' : 'year')}
              >
                {title}
                <ChevronDown />
              </button>
            )
          )}
          <button
            type="button"
            disabled={shiftMonth(origin, stride) > maxPage}
            aria-label={t('向后翻页', 'Next page')}
            onClick={() => flip(1)}
          >
            <ChevronRight />
          </button>
        </div>
        {view === 'day' ? <div className="date-pages">{painted.map(days)}</div> : tiles(view)}
        {view === 'year' && recent.length > 0 && (
          <div className="date-recent">
            <span>{t('历史年份', 'History')}</span>
            {recent.map((y) => (
              <button type="button" key={y} onClick={() => choose(dateAt(y))}>
                {y}
              </button>
            ))}
          </div>
        )}
        <div className="date-footer">
          {custom ? (
            <>
              <span role="status" data-error={!waiting && !valid}>
                {valid
                  ? en
                    ? end - start + 1 + (end === start ? ' day' : ' days')
                    : '共 ' + (end - start + 1) + ' 天'
                  : waiting
                    ? preview
                      ? spanLabel(preview)
                      : t('请选择结束日期', 'Choose end date')
                    : start === undefined || end === undefined
                      ? t('请输入有效日期', 'Check the dates')
                      : t('结束日期早于开始日期', 'End precedes start')}
              </span>
              <button type="button" onClick={close}>
                <Icon name="cancelEdit" size={15} />
                {t('取消', 'Cancel')}
              </button>
              <button type="submit" className="date-apply" disabled={!valid}>
                <Check />
                {t('应用', 'Apply')}
              </button>
            </>
          ) : (
            <>
              {!canType ? (
                <span>{spanLabel(range)}</span>
              ) : typed === undefined ? (
                <button
                  type="button"
                  className="date-type"
                  aria-label={t('输入日期', 'Enter date')}
                  onClick={() => edit(isoDay(q.day).slice(0, q.kind === 'month' ? 7 : 10))}
                >
                  {spanLabel(preview ?? range)} <PencilLine />
                </button>
              ) : (
                <div className="date-jump">
                  <input
                    type="text"
                    autoFocus
                    autoComplete="off"
                    aria-label={t('定位日期', 'Go to date')}
                    placeholder={q.kind === 'month' ? 'YYYY-MM' : 'YYYY-MM-DD'}
                    maxLength={q.kind === 'month' ? 7 : 10}
                    aria-invalid={typedDay === undefined}
                    onFocus={(e) => e.currentTarget.select()}
                    value={typed}
                    onChange={(e) => edit(e.currentTarget.value)}
                  />
                  <FieldClear visible={!!typed} label={t('清空日期输入', 'Clear date')} onClear={() => edit('')} />
                  <button
                    type="submit"
                    disabled={typedDay === undefined}
                    aria-label={t('应用日期', 'Apply date')}
                  >
                    <Check />
                  </button>
                </div>
              )}
              <button type="button" onClick={() => apply({ kind: q.kind, day: today })}>
                <CalendarClock size={15} aria-hidden="true" />
                {current}
              </button>
            </>
          )}
        </div>
      </form>
    </dialog>
  )
}

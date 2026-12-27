import { usePreviewExit } from '../../lib/Interactions'
import { openModal, closeModal } from '../../ui/modalMotion'
import { Icon } from '../../ui/Controls'
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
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
  dayMs,
  isoDay,
  lastDay,
  localDay,
  parseDay,
  shiftMonth,
  type Query,
  type Span
} from '../../../../core/listeningRange'
import { spanLabel } from './reportLabels'
import './datePicker.css'

type Period = Exclude<Query, { kind: 'all' }>
type View = 'day' | 'month' | 'quarter' | 'year'
type Props = {
  query: Period
  years: number[]
  en: boolean
  trigger: RefObject<HTMLButtonElement | null>
  apply: (value: Query) => void
  close: () => void
}

const yearOf = (d: number) => dayDate(d).getUTCFullYear()
const monthOf = (d: number) => dayDate(d).getUTCMonth()
const monthStart = (day: number) => day - dayDate(day).getUTCDate() + 1
const dateAt = (year: number, month = 0) => Date.UTC(year, month, 1) / dayMs
const limit = (d: number) => Math.max(0, Math.min(lastDay, d))
const isInside = (d: number, span?: Span) => !!span && d >= span.start && d <= span.end
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const monthName = (m: number, en: boolean) => (en ? months[m] : m + 1 + ' 月')
const monthCaption = (day: number, en: boolean) =>
  en ? months[monthOf(day)] + ' ' + yearOf(day) : yearOf(day) + ' 年 ' + (monthOf(day) + 1) + ' 月'
const yearPageStart = (y: number) => 1970 + 12 * Math.floor((y - 1970) / 12)
const gridStart = (view: View, day: number) => {
  if (view === 'year') return dateAt(yearPageStart(yearOf(day)))
  if (view === 'day') return monthStart(day)
  return dateAt(yearOf(day))
}

export function periodCaption(q: Period, en: boolean) {
  const day = q.day
  switch (q.kind) {
    case 'year':
      return String(yearOf(day)) + (en ? '' : ' 年')
    case 'quarter':
      return yearOf(day) + ' · Q' + (Math.floor(monthOf(day) / 3) + 1)
    case 'month':
      return monthCaption(day, en)
    case 'day':
      return isoDay(day)
    case 'week':
    case 'custom':
      return spanLabel(bounds(q))
  }
}

// A modal keeps keyboard shortcuts out of the player. Anchor it to the toolbar
// while leaving enough room for both the calendar and the footer at high zoom.
function usePlacement(trigger: Props['trigger']) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = ref.current!
    const anchor = trigger.current!
    const place = () => {
      const bar = anchor.parentElement!.getBoundingClientRect()
      const rightAligned = bar.right - node.offsetWidth
      const x = Math.min(
        innerWidth - node.offsetWidth - 12,
        anchor.dataset.range ? Math.max(bar.left, rightAligned) : rightAligned
      )
      const y = Math.min(innerHeight - node.offsetHeight - 12, bar.bottom + 6)
      node.style.left = Math.max(12, x) + 'px'
      node.style.top = Math.max(12, y) + 'px'
    }
    // Start on the selected date without first selecting the text in the start field.
    node.querySelector<HTMLButtonElement>('[data-cell][tabindex="0"]')?.setAttribute('autofocus', '')
    openModal(node)
    place()
    const observer = new ResizeObserver(place)
    observer.observe(node)
    observer.observe(anchor.parentElement!)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('resize', place)
      observer.disconnect()
      closeModal(node)
      anchor.focus({ preventScroll: true })
    }
  }, [trigger])
  return ref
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
  const [wide, setWide] = useState(innerWidth >= 880)
  const [from, setFrom] = useState(isoDay(range.start))
  const [to, setTo] = useState(isoDay(range.end))
  const [edge, setEdge] = useState<'start' | 'end'>('start')
  const [hover, point] = useState<number>()
  usePreviewExit(hover !== undefined, () => point(undefined))
  const [typed, edit] = useState<string>()
  const typedDay = typed === undefined ? undefined : parseDay(q.kind === 'month' ? typed + '-01' : typed)
  const canType = q.kind === 'day' || q.kind === 'week' || q.kind === 'month'
  const ref = usePlacement(trigger)
  const focusGrid = useRef(true)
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
  const columns = view === 'day' ? 7 : view === 'quarter' ? 2 : 3
  const stride = view === 'year' ? 144 : view === 'day' ? 1 : 12
  const current = t('回到当前', 'Current period')
  const maxPage = two ? shiftMonth(monthStart(lastDay), -1) : monthStart(lastDay)
  // When the second month folds away, keep the focused day in the remaining grid.
  const origin = two ? Math.min(leftMonth, maxPage) : gridStart(view, cursor)
  const painted = two ? [origin, shiftMonth(origin, 1)] : [origin]
  const recent = years.filter((y) => y !== yearOf(today))

  useLayoutEffect(() => {
    const breakpoint = matchMedia('(min-width: 880px)')
    const resize = () => {
      point(undefined)
      setWide(breakpoint.matches)
    }
    breakpoint.addEventListener('change', resize)
    return () => breakpoint.removeEventListener('change', resize)
  }, [])
  useLayoutEffect(() => {
    const node = ref.current!
    if (focusGrid.current) {
      node.querySelector<HTMLButtonElement>('[data-cell][tabindex="0"]')?.focus({ preventScroll: true })
      focusGrid.current = false
    }
  })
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
      if (edge === 'start' || start === undefined) {
        setFrom(isoDay(day))
        setTo('')
        setEdge('end')
      } else {
        setFrom(isoDay(Math.min(start, day)))
        setTo(isoDay(Math.max(start, day)))
        setEdge('start')
      }
      go(day)
    } else apply({ kind: q.kind, day })
  }
  function shortcut(n: number) {
    const first = Math.max(0, today - n + 1)
    setFrom(isoDay(first))
    setTo(isoDay(today))
    setEdge('start')
    go(today, 'day', false)
    if (wide) setLeftMonth(Math.max(0, shiftMonth(monthStart(today), -1)))
  }
  function move(e: KeyboardEvent<HTMLButtonElement>, day: number, index: number) {
    const steps: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -columns,
      ArrowDown: columns,
      Home: -(index % columns),
      End: columns - 1 - (index % columns)
    }
    const delta = steps[e.key]
    let target
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      const n = e.shiftKey && view === 'day' ? 12 : stride
      target = shiftMonth(day, e.key === 'PageUp' ? -n : n)
    } else if (delta !== undefined) {
      const n = view === 'quarter' ? 3 : view === 'year' ? 12 : 1
      target = view === 'day' ? day + delta : shiftMonth(day, delta * n)
    } else return
    e.preventDefault()
    go(target)
    if (view === 'day') point(limit(target))
  }

  function field(which: 'start' | 'end') {
    const first = which === 'start'
    const value = first ? from : to
    const name = first ? t('开始日期', 'Start date') : t('结束日期', 'End date')
    return (
      <label data-active={edge === which}>
        <span>{name}</span>
        <input
          type="text"
          aria-label={name}
          autoComplete="off"
          maxLength={10}
          placeholder="YYYY-MM-DD"
          value={value}
          aria-invalid={first ? start === undefined : !waiting && !valid}
          onFocus={(e) => {
            e.currentTarget.select()
            setEdge(which)
            go(parseDay(value) ?? cursor, 'day', false)
          }}
          onChange={(e) => {
            const text = e.currentTarget.value
            if (first) setFrom(text)
            else setTo(text)
            const d = parseDay(text)
            if (d !== undefined) go(d, 'day', false)
          }}
        />
      </label>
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
    const step = kind === 'year' ? 12 : kind === 'quarter' ? 3 : 1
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
        if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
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

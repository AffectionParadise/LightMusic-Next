import { bounds, dayDate, dayMs, isoDay, lastDay, parseDay, shiftMonth, type Query, type Span } from '../../../../core/listeningRange'
import { spanLabel } from './reportLabels'

export type Period = Exclude<Query, { kind: 'all' }>

export type View = 'day' | 'month' | 'quarter' | 'year'

export const yearOf = (d: number) => dayDate(d).getUTCFullYear()

const monthOf = (d: number) => dayDate(d).getUTCMonth()

export const monthStart = (day: number) => day - dayDate(day).getUTCDate() + 1

export const dateAt = (year: number, month = 0) => Date.UTC(year, month, 1) / dayMs

export const limit = (d: number) => Math.max(0, Math.min(lastDay, d))

export const isInside = (d: number, span?: Span) => !!span && d >= span.start && d <= span.end

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const monthName = (m: number, en: boolean) => (en ? months[m] : m + 1 + ' 月')

export const monthCaption = (day: number, en: boolean) =>
  en ? months[monthOf(day)] + ' ' + yearOf(day) : yearOf(day) + ' 年 ' + (monthOf(day) + 1) + ' 月'

const yearPageStart = (y: number) => 1970 + 12 * Math.floor((y - 1970) / 12)

export const gridStart = (view: View, day: number) => {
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

// 按钮翻页与键盘翻页均以月为单位。日期格横向移动一天，其余视图按单元覆盖的月份移动。
export const pageMonths = (view: View) => view === 'year' ? 144 : view === 'day' ? 1 : 12
export const tileMonths = (view: Exclude<View, 'day'>) => view === 'year' ? 12 : view === 'quarter' ? 3 : 1

export function calendarTarget(view: View, day: number, index: number, key: string, shift: boolean) {
  if (key === 'PageUp' || key === 'PageDown') {
    const months = shift && view === 'day' ? 12 : pageMonths(view)
    return limit(shiftMonth(day, key === 'PageUp' ? -months : months))
  }
  const columns = view === 'day' ? 7 : view === 'quarter' ? 2 : 3
  const steps: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -columns,
    ArrowDown: columns,
    Home: -(index % columns),
    End: columns - 1 - (index % columns)
  }
  if (!Object.hasOwn(steps, key)) return
  const delta = steps[key]
  return limit(view === 'day' ? day + delta : shiftMonth(day, delta * tileMonths(view)))
}

export type RangeDraft = { start: string; end: string; edge: 'start' | 'end' }

export function rangeDraft(start: number, end: number): RangeDraft {
  return { start: isoDay(start), end: isoDay(end), edge: 'start' }
}

// 手填的倒序日期交给表单报错，点选第二天时才按时间先后归一化。
export function pickDate(draft: RangeDraft, day: number): RangeDraft {
  const start = parseDay(draft.start)
  if (draft.edge === 'start' || start === undefined) return { start: isoDay(day), end: '', edge: 'end' }
  return rangeDraft(Math.min(start, day), Math.max(start, day))
}

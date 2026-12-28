import { bounds, dayDate, dayMs, isoDay, lastDay, type Query, type Span } from '../../../../core/listeningRange'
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

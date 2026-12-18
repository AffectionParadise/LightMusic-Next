import type { Breakdown, ListeningReport } from '../../../../core/listening'
import { dayDate, isoDay, type Kind, type Span, type Step } from '../../../../core/listeningRange'

const labels: Record<Kind, [string, string]> = {
  day: ['日', 'Day'],
  week: ['周', 'Week'],
  month: ['月', 'Month'],
  quarter: ['季度', 'Quarter'],
  year: ['年', 'Year'],
  all: ['全部', 'All'],
  custom: ['自定义', 'Custom']
}
const steps: Record<Step, [string, string]> = {
  period: ['分时趋势', 'By time of day'],
  day: ['每日趋势', 'By day'],
  week: ['每周趋势', 'By week'],
  month: ['每月趋势', 'By month'],
  year: ['年度趋势', 'By year']
}
export const kindTitle = (kind: Kind, en: boolean) => labels[kind][+en]
export const trendTitle = (step: Step, en: boolean) => steps[step][+en]
export function spanLabel({ start, end }: Span) {
  const a = isoDay(start),
    b = isoDay(end)
  return start === end ? a : a + ' – ' + (a.slice(0, 4) === b.slice(0, 4) ? b.slice(5) : b)
}
export function periodTitle(r: ListeningReport, en: boolean) {
  const y = dayDate(r.range.start).getUTCFullYear()
  const m = dayDate(r.range.start).getUTCMonth()
  switch (r.query.kind) {
    case 'year':
      return String(y)
    case 'quarter':
      return y + ' · Q' + (Math.floor(m / 3) + 1)
    case 'month':
      return isoDay(r.range.start).slice(0, 7)
    case 'day':
      return isoDay(r.range.start)
    case 'week':
      return en ? 'Week' : '周报'
    case 'all':
      return en ? 'All time' : '全部记录'
    case 'custom':
      return en ? 'Custom' : '自定义'
  }
}
export function axisLabel(r: ListeningReport, i: number, en: boolean, full = false) {
  const g = r.buckets[i]
  const d = dayDate(g.start)
  if (r.step === 'period')
    return (
      String(i * 6).padStart(2, '0') +
      ':00' +
      (full ? ' – ' + String((i + 1) * 6).padStart(2, '0') + ':00' : '')
    )
  if (full && r.step !== 'month') return spanLabel(g)
  if (r.step === 'month') {
    if (r.query.kind === 'year')
      return en
        ? d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })
        : d.getUTCMonth() + 1 + '月'
    return full ? spanLabel(g) : isoDay(g.start).slice(2, 7).replace('-', '/')
  }
  if (r.step === 'year') return String(d.getUTCFullYear())
  if (r.step === 'week' || r.buckets.length <= 7) return d.getUTCMonth() + 1 + '/' + d.getUTCDate()
  return String(d.getUTCDate())
}
export function tickVisible(i: number, n: number) {
  if (n <= 12) return true
  const stride = Math.ceil((n - 1) / 7)
  return i === n - 1 || (i % stride === 0 && n - i > stride * 0.6)
}
export const dayPeak = (r: ListeningReport) => r.daily.reduce((a, b) => Math.max(a, b), 0)
export function recordStamp(r: ListeningReport) {
  const a = dayDate(r.range.start).getUTCFullYear(),
    b = dayDate(r.range.end).getUTCFullYear()
  return a === b ? String(a) : a + '–' + b
}
export const visualSeries = (r: ListeningReport) =>
  r.daily.length > 366 || r.daily.length === 1 ? r.buckets.map((b) => b.ms) : r.daily

const groupNames: Record<Breakdown['by'], [string, string]> = {
  hour: ['时段曲目', 'Tracks by time'],
  weekend: ['周中与周末', 'Weekdays and weekend'],
  third: ['月内变化', 'Three parts of the month'],
  month: ['月份对比', 'Month comparison'],
  quarter: ['季度对比', 'Quarter comparison'],
  year: ['历年对比', 'Year comparison'],
  half: ['前后半程', 'First and second half']
}
export const segmentTitle = (by: Breakdown['by'], en: boolean) => groupNames[by][+en]
export function segmentLabel(by: Breakdown['by'], n: number, en: boolean) {
  switch (by) {
    case 'hour':
      return (en ? ['Night', 'Morning', 'Afternoon', 'Evening'] : ['凌晨', '上午', '下午', '夜晚'])[n]
    case 'third':
      return (en ? ['1–10', '11–20', '21–end'] : ['上旬', '中旬', '下旬'])[n]
    case 'weekend':
      return (en ? ['Mon–Fri', 'Sat–Sun'] : ['周一至周五', '周六、周日'])[n]
    case 'quarter':
      return 'Q' + (n + 1)
    case 'month':
      return en
        ? new Date(Date.UTC(2020, n, 1)).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
        : n + 1 + '月'
    case 'year':
      return String(n)
    case 'half':
      return (en ? ['First half', 'Second half'] : ['前半程', '后半程'])[n]
  }
}

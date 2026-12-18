// A day number represents a local calendar date, never an instant or UTC offset.
export const dayMs = 86400000
export const localDay = (d = new Date()) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / dayMs
export const dayDate = (day: number) => new Date(day * dayMs)
export const isoDay = (day: number) => dayDate(day).toISOString().slice(0, 10)
export const kinds = ['day', 'week', 'month', 'quarter', 'year', 'all', 'custom'] as const
export type Kind = (typeof kinds)[number]
export type Query =
  | { kind: Exclude<Kind, 'custom' | 'all'>; day: number }
  | { kind: 'custom'; day: number; end: number }
  | { kind: 'all' }
export type Span = { start: number; end: number }
export const lastDay = Date.UTC(2244, 0, 1) / dayMs - 1
export const validYear = (y: number) => Number.isInteger(y) && y >= 1970 && y <= 2243
export const yearQuery = (year: number): Query => ({ kind: 'year', day: Date.UTC(year, 0, 1) / dayMs })
// Text fields use local calendar dates. Reject impossible dates instead of rolling them into the next month.
export function parseDay(text: string): number | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return
  const day = Date.parse(text) / dayMs
  if (day >= 0 && day <= lastDay && isoDay(day) === text) return day
}

export function shiftMonth(day: number, delta: number) {
  const d = dayDate(day)
  const y = d.getUTCFullYear()
  const m = d.getUTCMonth() + delta
  const last = Date.UTC(y, m + 1, 0) / dayMs
  return Math.min(last, Date.UTC(y, m, d.getUTCDate()) / dayMs)
}

export function calendarDays(day: number) {
  const date = dayDate(day)
  const first = day - date.getUTCDate() + 1
  const start = first - ((dayDate(first).getUTCDay() + 6) % 7)
  return Array.from({ length: 42 }, (_, i) => start + i)
}

export function validQuery(input: unknown): input is Query | number {
  if (typeof input === 'number') return validYear(input)
  if (!input || typeof input !== 'object') return false
  const q = input as Query
  const size = Object.keys(q).length
  if (q.kind === 'all') return size === 1
  if (!kinds.includes(q.kind) || !Number.isSafeInteger(q.day) || q.day < 0 || q.day > lastDay) return false
  return q.kind === 'custom'
    ? size === 3 && Number.isSafeInteger(q.end) && q.day <= q.end && q.end <= lastDay
    : size === 2
}

export function bounds(q: Query, all?: Span): Span {
  if (q.kind === 'all') return all ?? { start: localDay(), end: localDay() }
  const start = q.day
  if (q.kind === 'custom') return { start, end: q.end }
  if (q.kind === 'day') return { start, end: start }
  const d = dayDate(start)
  if (q.kind === 'week') {
    const monday = start - ((d.getUTCDay() + 6) % 7)
    return { start: Math.max(0, monday), end: Math.min(lastDay, monday + 6) }
  }
  const months = q.kind === 'quarter' ? 3 : q.kind === 'month' ? 1 : 12
  const m = Math.floor(d.getUTCMonth() / months) * months
  const at = (n: number) => Date.UTC(d.getUTCFullYear(), n, 1) / dayMs
  return { start: at(m), end: at(m + months) - 1 }
}

export function adjacent(q: Query, direction: -1 | 1): Query | undefined {
  if (q.kind === 'all') return
  const { start, end } = bounds(q)
  const day = direction === 1 ? end + 1 : start - 1
  const next: Query =
    q.kind === 'custom'
      ? {
          kind: 'custom',
          day: start + direction * (end - start + 1),
          end: end + direction * (end - start + 1)
        }
      : { kind: q.kind, day }
  return validQuery(next) ? next : undefined
}

export type Step = 'period' | 'day' | 'week' | 'month' | 'year'
export function groupDays({ start, end }: Span) {
  const length = end - start + 1
  const step: Step =
    length === 1
      ? 'period'
      : length <= 31
        ? 'day'
        : length <= 120
          ? 'week'
          : length <= 731
            ? 'month'
            : 'year'
  if (step === 'period')
    return {
      step,
      groups: Array.from({ length: 4 }, () => ({ start, end })),
      index: (_day: number, period: number) => period
    }
  const groups: Span[] = []
  const yearsPerBar = Math.ceil((dayDate(end).getUTCFullYear() - dayDate(start).getUTCFullYear() + 1) / 24)
  for (let day = start; day <= end;) {
    let until: number
    if (step === 'year') until = Date.UTC(dayDate(day).getUTCFullYear() + yearsPerBar, 0, 1) / dayMs - 1
    else until = bounds({ kind: step, day }).end
    groups.push({ start: day, end: Math.min(end, until) })
    day = until + 1
  }
  const first = dayDate(start)
  const index = (day: number) => {
    if (step === 'day') return day - start
    if (step === 'week') return Math.floor((day - start + ((first.getUTCDay() + 6) % 7)) / 7)
    const d = dayDate(day)
    const years = d.getUTCFullYear() - first.getUTCFullYear()
    return step === 'year'
      ? Math.floor(years / yearsPerBar)
      : years * 12 + d.getUTCMonth() - first.getUTCMonth()
  }
  return { step, groups, index }
}

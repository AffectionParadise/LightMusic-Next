import { Icon } from '../../ui/Controls'
import { useRef, useState } from 'react'
import { Reveal } from '../../ui/Disclosure'
import { moveTabFocus } from '../../ui/PageTabs'
import { SlidingMark } from '../../ui/SlidingMark'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { adjacent, bounds, kinds, localDay, type Query } from '../../../../core/listeningRange'
import { kindTitle, spanLabel } from './reportLabels'
import { DatePicker, periodCaption } from './DatePicker'
import './range.css'

type Props = { query: Query; choose: (q: Query) => void; years: number[]; en: boolean }

export function ReportRange({ query: q, choose, en, years }: Props) {
  const [open, show] = useState<'custom' | 'date'>()
  const trigger = useRef<HTMLButtonElement>(null)
  const custom = useRef<HTMLButtonElement>(null)
  const t = (a: string, b: string) => (en ? b : a)
  const today = localDay()
  const draft: Query =
    open === 'custom' && q.kind !== 'custom'
      ? { kind: 'custom', day: Math.max(0, today - 29), end: today }
      : q
  const range = bounds(q)
  const current = range.start <= today && today <= range.end
  const anchor = current || q.kind === 'all' ? today : q.day
  const prev = adjacent(q, -1)
  const next = adjacent(q, 1)
  const reset = t('回到当前', 'Current period')
  return (
    <div className="report-range">
      <div
        role="group"
        aria-label={t('时间维度', 'Time range')}
        className="page-tabs report-tabs"
        onKeyDown={moveTabFocus}
      >
        <SlidingMark />
        {kinds.map((kind) => (
          <button
            key={kind}
            ref={kind === 'custom' ? custom : undefined}
            aria-haspopup={kind === 'custom' ? 'dialog' : undefined}
            aria-expanded={kind === 'custom' ? open === 'custom' : undefined}
            data-range={kind}
            aria-pressed={kind === q.kind}
            onClick={() => {
              if (kind === 'custom') return show('custom')
              if (kind === q.kind) return
              if (kind === 'all') choose({ kind })
              else choose({ kind, day: anchor })
            }}
          >
            {kindTitle(kind, en)}
          </button>
        ))}
      </div>
      <Reveal className="report-step">
        {q.kind !== 'all' && (
          <div className="report-pager">
            <button
              disabled={!prev}
              aria-label={t('上一周期', 'Previous period')}
              onClick={() => prev && choose(prev)}
            >
              <ChevronLeft />
            </button>
            <button
              className="report-date"
              ref={trigger}
              aria-haspopup="dialog"
              aria-expanded={open === 'date'}
              data-tip={spanLabel(range)}
              aria-label={t('选择日期', 'Choose date') + ' · ' + periodCaption(q, en)}
              onClick={() => show('date')}
            >
              <CalendarDays />
              {periodCaption(q, en)}
              <ChevronDown />
            </button>
            <button
              disabled={!next}
              aria-label={t('下一周期', 'Next period')}
              onClick={() => next && choose(next)}
            >
              <ChevronRight />
            </button>
            {q.kind !== 'custom' && (
              <button
                className="report-now"
                disabled={current}
                aria-label={reset}
                data-tip={reset}
                onClick={() => choose({ kind: q.kind, day: localDay() })}
              >
                <Icon name="resetPeriod" />
              </button>
            )}
          </div>
        )}
      </Reveal>
      {open && draft.kind !== 'all' && (
        <DatePicker
          query={draft}
          years={years}
          en={en}
          trigger={open === 'custom' ? custom : trigger}
          close={() => show(undefined)}
          apply={(value) => {
            choose(value)
            show(undefined)
          }}
        />
      )}
    </div>
  )
}

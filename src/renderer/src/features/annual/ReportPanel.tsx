import { useRef, type ReactNode } from 'react'
import { DisclosureLabel, Reveal } from '../../ui/Disclosure'
import { timeLabel } from './annualArt'
import { share } from './ReportPatterns'

export type PanelControls = {
  open: boolean
  toggle: (open: boolean) => void
  failed: boolean
  retry: () => void
}

type PanelProps = {
  kind: 'play' | 'library'
  heading: string
  note: string
  error?: string
  controls: PanelControls
  en: boolean
  children: ReactNode
}

export function ReportPanel({ kind, heading, note, error, controls, en, children }: PanelProps) {
  const { open, toggle, retry } = controls
  const ref = useRef<HTMLButtonElement>(null)
  const plays = kind === 'play'
  const t = (zh: string, eng: string) => (en ? eng : zh)
  return (
    <section
      className={'report-panel ' + kind + '-breakdown'}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open && !e.defaultPrevented) {
          e.stopPropagation()
          toggle(false)
          ref.current?.focus()
        }
      }}
    >
      <div className="insight-heading">
        <h2>{heading}</h2>
        <span>{note}</span>
        <button
          ref={ref}
          className={'annual-history report-toggle ' + kind + '-toggle'}
          data-visit={plays ? 'plays' : kind}
          aria-expanded={open}
          onClick={() => toggle(!open)}
        >
          <DisclosureLabel
            expanded={open}
            more={plays ? t('查看统计', 'Show insights') : t('查看分布', 'Show breakdown')}
            less={plays ? t('收起统计', 'Hide insights') : t('收起分布', 'Hide breakdown')}
          />
        </button>
      </div>
      <Reveal className={kind + '-reveal'}>
        {open && (
          <div className="play-contents">
            {error ? (
              <div role="status" className="play-message">
                {error}
                <button
                  className="annual-history play-retry"
                  onClick={() => {
                    ref.current?.focus()
                    retry()
                  }}
                >
                  {t('重试', 'Retry')}
                </button>
              </div>
            ) : (
              children
            )}
          </div>
        )}
      </Reveal>
    </section>
  )
}

type BarProps = { label: string; ms: number; total: number; en: boolean; children?: ReactNode }

export function TimeBar({ label, ms, total, en, children }: BarProps) {
  return (
    <li>
      <div>
        <span data-tip={label}>{label}</span>
        <b>
          {timeLabel(ms, en)} · {share(ms, total)}
        </b>
        {children}
      </div>
      <i aria-hidden="true">
        <i style={{ width: (ms / total) * 100 + '%' }} />
      </i>
    </li>
  )
}

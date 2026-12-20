import { useEffect, useMemo, useRef, useState } from 'react'
import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay'
import type { Sheet } from '../../../../shared/sheets'
import {
  chordLabel,
  readMelody,
  shiftedKey,
  transposeMelody,
  ukuleleFrets,
  type MelodyBar,
  type MelodyNote
} from './scoreNotation'
import './kugouScore.css'

export function instrumentName(instrument: number, en: boolean) {
  return (
    en
      ? ['All instruments', 'Guitar', 'Ukulele', 'Piano', 'Numbered notation']
      : ['全部乐器', '吉他', '尤克里里', '钢琴', '简谱']
  )[instrument]
}

function Fingering({ name, en }: { name: string; en: boolean }) {
  const frets = useMemo(() => ukuleleFrets(name), [name])
  const first = frets ? Math.max(1, Math.max(...frets) - 3) : 1
  return (
    <figure className="score-shape">
      <figcaption>{chordLabel(name)}</figcaption>
      {frets ? (
        <svg viewBox="0 0 100 112" role="img" aria-label={name + ' · G C E A · ' + frets.join(' ')}>
          {first > 1 && (
            <text x="9" y="29" fontSize="11">
              {first}
            </text>
          )}
          {[0, 1, 2, 3, 4].map((i) => (
            <path
              key={i}
              d={'M23 ' + (17 + i * 18) + 'h54'}
              stroke="currentColor"
              strokeWidth={!i && first === 1 ? 3 : 1}
            />
          ))}
          {frets.map((f, i) => (
            <g key={i} transform={'translate(' + (23 + 18 * i) + ' 0)'}>
              <path d="M0 17v72" stroke="currentColor" strokeWidth="1.1" />
              {f ? (
                <circle cy={26 + (f - first) * 18} r="5.8" />
              ) : (
                <circle cy="8" r="3.1" fill="none" stroke="currentColor" strokeWidth="1.5" />
              )}
              <text y="104" fontSize="12">
                {'GCEA'[i]}
              </text>
            </g>
          ))}
        </svg>
      ) : (
        <small>{en ? 'Name only' : '仅和弦名'}</small>
      )}
    </figure>
  )
}

function Shapes({ names, en }: { names: string[]; en: boolean }) {
  return (
    <div className="score-frets">
      {[...new Set(names)].slice(0, 64).map((name) => (
        <Fingering key={name} name={name} en={en} />
      ))}
    </div>
  )
}
export function ScoreChords({ sets, en }: { sets: NonNullable<Sheet['chordSets']>; en: boolean }) {
  return (
    <div className="kg-score-chords">
      <div className="score-note">
        {en
          ? 'G4 · C4 · E4 · A4   /   Local fingerings for the listed chords. No timing data.'
          : '标准调弦 G4 · C4 · E4 · A4　按来源和弦推算指法，未提供时值。'}
      </div>
      {(['basic', 'advanced'] as const).map(
        (k) =>
          !!sets[k].length && (
            <section key={k}>
              <h3>{k === 'basic' ? (en ? 'Basic' : '基础版') : en ? 'Advanced' : '进阶版'}</h3>
              <Shapes names={sets[k]} en={en} />
            </section>
          )
      )}
    </div>
  )
}

function Digit({ n }: { n: MelodyNote }) {
  return (
    <span className="score-digit" style={{ flexGrow: n.beats }}>
      <span className="score-chord">{n.chord}</span>
      <span className="score-pitch">
        {n.accidental && <sup>{n.accidental}</sup>}
        <b>
          {n.degree}
          {!!n.register && (
            <i
              className={n.register > 0 ? 'high' : 'low'}
              style={n.register < 0 ? { marginTop: n.beams * 3 } : undefined}
            >
              {'•\n'.repeat(Math.abs(n.register))}
            </i>
          )}
          {n.beams > 0 && (
            <span className="score-beams">
              {Array.from({ length: n.beams }, (_, i) => (
                <i key={i} />
              ))}
            </span>
          )}
        </b>
        {n.dots > 0 && <span>·</span>}
        {Array.from({ length: Math.max(0, n.beats - 1) }, (_, i) => (
          <span className="score-sustain" key={i}>
            {n.degree ? '–' : '0'}
          </span>
        ))}
        {n.tied && <span className="tie-start" />}
        {n.tieEnd && <span className="tie-end" />}
      </span>
      <span className="score-syllable">{n.lyric}</span>
    </span>
  )
}

function Numbered({ bars, uke, en }: { bars: MelodyBar[]; uke: boolean; en: boolean }) {
  const chords = bars.flatMap((t) => t.notes.flatMap((n) => n.chord || []))
  return (
    <>
      {uke && (
        <section className="score-uke">
          <small>
            {en
              ? 'G4 · C4 · E4 · A4   /   Local accompaniment from excerpt harmonies'
              : '标准调弦 G4 · C4 · E4 · A4　按片段和弦本地转配'}
          </small>
          <Shapes names={chords} en={en} />
        </section>
      )}
      <div className="score-bars" aria-label={en ? 'Numbered melody' : '数字简谱'}>
        {bars.map((bar, i) => (
          <div className="score-bar" key={i} data-measure={bar.number}>
            <span className="score-bar-index">{bar.number}</span>
            {(!i || bar.key !== bars[i - 1].key || bar.meter !== bars[i - 1].meter) && (
              <span className="score-key">
                1 = {bar.key}　{bar.meter}
              </span>
            )}
            {bar.notes.map((n, j) => (
              <Digit key={j} n={n} />
            ))}
          </div>
        ))}
      </div>
    </>
  )
}

function Staff({ doc, en }: { doc: Document; en: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const [state, setState] = useState('loading')
  const [retry, reload] = useState(0)
  useEffect(() => {
    let alive = true
    let score: OpenSheetMusicDisplay | undefined
    async function draw() {
      setState('loading')
      const { OpenSheetMusicDisplay } = await import('opensheetmusicdisplay')
      if (!alive || !host.current) return
      score = new OpenSheetMusicDisplay(host.current, {
        backend: 'svg',
        autoResize: false,
        drawTitle: false,
        disableCursor: true
      })
      // The string overload also accepts URLs. Pass a parsed, inert document only.
      await score.load(doc)
      if (!alive) return
      score.Zoom = 0.85
      score.render()
      if (!host.current.querySelector('svg path')) throw Error()
      setState('ready')
    }
    draw().catch(() => {
      if (alive) {
        score?.destroy()
        setState('failed')
      }
    })
    return () => {
      alive = false
      score?.destroy()
    }
  }, [doc, retry])
  return (
    <>
      {state === 'loading' && <p role="status">{en ? 'Preparing notation…' : '正在排版…'}</p>}
      {state === 'failed' && (
        <div role="alert">
          <p>{en ? 'Unable to engrave this excerpt.' : '这段曲谱暂时无法排版。'}</p>
          <button className="pill" onClick={() => reload(retry + 1)}>
            {en ? 'Retry' : '重试'}
          </button>
        </div>
      )}
      <div
        className="kg-engraving"
        ref={host}
        style={{ visibility: state === 'ready' ? 'visible' : 'hidden' }}
      />
    </>
  )
}

type Props = {
  xml: string
  zoom: number
  en: boolean
  instrument?: number
  title: string
  by: string
  uke?: boolean
}
export function KugouScore({ xml, zoom, en, instrument, title, by, uke }: Props) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const doc = useMemo(() => new DOMParser().parseFromString(xml, 'application/xml'), [xml])
  const bars = useMemo(() => readMelody(doc), [doc])
  const [steps, shift] = useState(0)
  const arrangement = useMemo(() => transposeMelody(bars, steps), [bars, steps])
  const hasChords = bars.some((bar) => bar.notes.some((n) => n.chord))
  const [mode, change] = useState(
    uke && hasChords ? 'uke' : instrument === 4 && bars.length ? 'numbered' : 'staff'
  )
  const [width, resize] = useState(0)
  const area = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = area.current
    if (!el) return
    const observer = new ResizeObserver((entries) => resize(Math.floor(entries[0].contentRect.width)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [mode])
  if (doc.documentElement.tagName !== 'score-partwise' || doc.querySelector('parsererror'))
    return <p role="alert">{cn('谱面格式无效', 'Invalid score format')}</p>
  const part = doc.querySelector('score-partwise > part')
  const first = part?.querySelector('measure')
  const tempo = Number(first?.querySelector('sound[tempo]')?.getAttribute('tempo'))
  const beats = first?.querySelector('time > beats')?.textContent
  const unit = first?.querySelector('time > beat-type')?.textContent
  const measures = part?.querySelectorAll('measure').length || 0
  const modes = [['staff', cn('原谱排版', 'Staff / TAB')]]
  if (bars.length) modes.push(['numbered', cn('数字简谱', 'Numbered')])
  if (hasChords) modes.push(['uke', cn('尤克里里伴奏', 'Ukulele')])
  const staff = mode === 'staff'
  return (
    <div className="score-layout">
      <div className="score-modes">
        <div role="group" aria-label={cn('谱面样式', 'Notation')}>
          {modes.map(([id, name]) => (
            <button key={id} aria-pressed={mode === id} onClick={() => change(id)}>
              {name}
            </button>
          ))}
        </div>
        {!staff && (
          <select
            aria-label={cn('谱面移调', 'Transpose score')}
            value={steps}
            onChange={(e) => shift(Number(e.target.value))}
          >
            {Array.from({ length: 13 }, (_, i) => i - 6).map((n) => (
              <option key={n} value={n}>
                {(n ? (n > 0 ? '+' : '') + n + cn(' 半音', ' st') : cn('原调', 'Original')) +
                  ' · 1=' +
                  shiftedKey(bars[0].key, n)}
              </option>
            ))}
          </select>
        )}
        <small className="kg-score-summary">
          {[
            staff
              ? cn('公开片段', 'Public excerpt')
              : cn('公开片段 · 本地转写', 'Excerpt · Local arrangement'),
            measures + cn(' 小节', ' measures'),
            beats && unit ? beats + '/' + unit : '',
            tempo > 0 && tempo < 1000 ? Math.round(tempo) + ' BPM' : ''
          ]
            .filter(Boolean)
            .join('　')}
        </small>
      </div>
      {uke && !hasChords && (
        <small role="status" className="score-page-count">
          {cn(
            '此级别的和弦无法完整对齐，已显示公开片段。',
            'Chords could not be aligned at this level. Showing the public excerpt.'
          )}
        </small>
      )}
      <div
        className="score-view kg-score"
        key={mode}
        tabIndex={0}
        role="region"
        ref={area}
        aria-label={cn('公开曲谱片段', 'Public score excerpt')}
      >
        <div
          className={'kg-score-paper ' + (staff ? 'is-staff' : 'is-numbered')}
          style={{ zoom: staff && width ? Math.min(1, width / 760) * zoom : zoom }}
        >
          <div className="score-mast">
            <strong>{title}</strong>
            <small>{by}</small>
          </div>
          {staff ? (
            <Staff doc={doc} en={en} />
          ) : (
            <Numbered bars={arrangement} uke={mode === 'uke'} en={en} />
          )}
        </div>
      </div>
    </div>
  )
}

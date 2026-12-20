import { useEffect, useRef, useState } from 'react'
import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay'
import type { Sheet } from '../../../../shared/sheets'
import './kugouScore.css'

export function instrumentName(instrument: number, en: boolean) {
  return (
    en
      ? ['All instruments', 'Guitar', 'Ukulele', 'Piano', 'Numbered notation']
      : ['全部乐器', '吉他', '尤克里里', '钢琴', '简谱']
  )[instrument]
}

type Props = { xml: string; zoom: number; en: boolean }

export function ScoreChords({ sets, en }: { sets: NonNullable<Sheet['chordSets']>; en: boolean }) {
  return (
    <details className="kg-score-chords">
      <summary>{en ? 'Chord names' : '查看和弦'}</summary>
      <small>
        {en
          ? 'Chord list only. Timing and bar positions are unavailable.'
          : '仅列出所用和弦，未提供节拍和小节位置。'}
      </small>
      {(['basic', 'advanced'] as const).map(
        (key) =>
          sets[key].length > 0 && (
            <div key={key}>
              <strong>{key === 'basic' ? (en ? 'Basic' : '基础版') : en ? 'Advanced' : '进阶版'}</strong>
              {sets[key].map((name) => (
                <span key={name}>{name}</span>
              ))}
            </div>
          )
      )}
    </details>
  )
}

export function KugouScore({ xml, zoom, en }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'loading' | 'failed' | 'ready'>('loading')
  const [retry, reload] = useState(0)
  const [summary, describe] = useState({ measures: 0, meter: '', tempo: '' })
  useEffect(() => {
    let alive = true
    let score: OpenSheetMusicDisplay | undefined
    async function draw() {
      setState('loading')
      const doc = new DOMParser().parseFromString(xml, 'application/xml')
      if (doc.documentElement.tagName !== 'score-partwise' || doc.querySelector('parsererror'))
        throw Error()
      const part = doc.querySelector('score-partwise > part')
      const first = part?.querySelector('measure')
      const beats = first?.querySelector('time > beats')?.textContent
      const unit = first?.querySelector('time > beat-type')?.textContent
      const tempo = Number(
        first?.querySelector('metronome > per-minute')?.textContent ||
          first?.querySelector('sound[tempo]')?.getAttribute('tempo')
      )
      describe({
        measures: part?.querySelectorAll('measure').length || 0,
        meter: beats && unit && /^\d{1,2}$/.test(beats) && /^\d{1,2}$/.test(unit) ? beats + '/' + unit : '',
        tempo: tempo > 0 && tempo < 1000 ? Math.round(tempo) + ' BPM' : ''
      })
      const { OpenSheetMusicDisplay } = await import('opensheetmusicdisplay')
      if (!alive || !host.current) return
      score = new OpenSheetMusicDisplay(host.current, {
        backend: 'svg',
        autoResize: false,
        drawTitle: false,
        disableCursor: true
      })
      // Pass only an inert XML document. The string overload can also open URLs.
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
  }, [xml, retry])
  return (
    <div
      className="score-view kg-score"
      tabIndex={0}
      role="region"
      aria-label={en ? 'Public score excerpt' : '公开曲谱片段'}
    >
      {state === 'loading' && <p role="status">{en ? 'Preparing notation…' : '正在排版…'}</p>}
      {state === 'ready' && (
        <div className="kg-score-summary">
          {[summary.measures + (en ? ' measures' : ' 小节'), summary.meter, summary.tempo]
            .filter(Boolean)
            .join(' · ')}
        </div>
      )}
      {state === 'failed' && (
        <div role="alert">
          <p>{en ? 'Could not display this excerpt.' : '这段曲谱暂时无法排版。'}</p>
          <button className="pill" onClick={() => reload(retry + 1)}>
            {en ? 'Retry' : '重试'}
          </button>
        </div>
      )}
      <div
        ref={host}
        className="kg-score-paper"
        style={{ zoom, visibility: state === 'ready' ? 'visible' : 'hidden' }}
      />
    </div>
  )
}

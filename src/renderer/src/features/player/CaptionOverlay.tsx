import { watchCaption } from './captionViewport'
import { AssCanvas } from '../lyrics/AssCanvas'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { type State } from '../../../../shared/model'
import { indexCaptions, type SubtitleRow } from '../../../../shared/playbackTools'

export const fmt = (t?: number) => {
  if (t == null) return '—'
  return (
    [Math.floor(t / 3600), Math.floor(t / 60) % 60, Math.floor(t) % 60]
      .map((n) => String(n).padStart(2, '0'))
      .join(':') +
    '.' +
    (Math.floor(t * 10) % 10)
  )
}
export function CaptionOverlay({ s, time }: { s: State; time: number }) {
  const revision = s.tools?.revision
  const [snapshot, store] = useState<{ revision: number; data: SubtitleRow[][] }>()
  useEffect(() => {
    let live = true
    if (revision != null)
      void window.light.captions(revision).then((data) => {
        if (live) store({ revision, data })
      })
    else store(undefined)
    return () => {
      live = false
    }
  }, [revision])
  const tracks = useMemo(() => snapshot?.data.map(indexCaptions) || [], [snapshot])
  const styled = !!s.tools && !s.tools.notes.plainAss && !s.prefs.highContrastCaptions
  const [renderers, setRenderers] = useState<Record<number, number>>({})
  const ready = useCallback(
    (i: number, ok: boolean) => {
      setRenderers((old) => ({ ...old, [i]: ok && revision != null ? revision : -1 }))
    },
    [revision]
  )
  useEffect(() => {
    if (!styled) setRenderers({})
  }, [styled])
  if (snapshot?.revision !== revision || !s.tools) return null
  const n = s.tools.notes
  const at = time * (n.scale || 1) + s.prefs.subtitleOffset + (n.offset || 0)
  const rows = tracks.flatMap((read, i) =>
    read(at + (i ? n.secondaryOffset || 0 : 0)).map((c) => ({ c, i }))
  )
  const scripts = styled ? snapshot?.data.map((track) => track[0]?.assScript) : undefined
  const placed = rows.filter(({ c }) => c.layout && !s.prefs.highContrastCaptions && !n.safeArea)
  const visible = rows.filter(
    (row) => (!scripts?.[row.i] || renderers[row.i] !== revision) && !placed.includes(row)
  )
  function body(c: SubtitleRow, i: number) {
    const now = at + (i ? n.secondaryOffset || 0 : 0)
    return (
      <span dir="auto">
        {c.speaker && (
          <b style={{ color: s.prefs.highContrastCaptions ? 'inherit' : voiceColor(c.speaker) }}>
            {c.speaker} ·{' '}
          </b>
        )}
        {c.runs && !s.prefs.highContrastCaptions
          ? c.runs.map((r, j) => (
              <span key={j} className={r.time > now ? 'cue-future' : ''}>
                {r.text}
              </span>
            ))
          : c.text}
      </span>
    )
  }
  return (
    <>
      {scripts?.map(
        (script, i) =>
          script && (
            <AssCanvas
              key={revision + '-' + i}
              script={script}
              track={i}
              ready={ready}
              scale={n.scale || 1}
              offset={s.prefs.subtitleOffset + (n.offset || 0) + (i ? n.secondaryOffset || 0 : 0)}
            />
          )
      )}
      {!!placed.length && <div className="cue-region">
        {placed.map(({ c, i }, index) => {
          const { vertical, position, line, size, align } = c.layout!
          const end = align === 'right' || align === 'end'
          const anchor = end ? 100 : align === 'left' || align === 'start' ? 0 : 50
          const p = position ?? anchor
          const length = Math.max(12, size ?? (anchor === 50 ? Math.min(p, 100 - p) * 2 : end ? p : 100 - p))
          const start = Math.max(0, Math.min(100 - length, p - (anchor * length) / 100))
          const cross = line ?? (vertical ? 7 : 86)
          const crossAxis = vertical === 'rl' ? 100 - cross : cross
          return (
            <div
              className="cue-plane"
              ref={watchCaption}
              key={index}
              style={{
                writingMode: vertical
                  ? (('vertical-' + vertical) as 'vertical-lr' | 'vertical-rl')
                  : 'horizontal-tb',
                fontSize: s.prefs.subtitleSize,
                textAlign: align || 'center',
                color: i ? '#ffde91' : 'white',
                inlineSize: length + '%',
                top: (vertical ? start : crossAxis) + '%',
                left: (vertical ? crossAxis : start) + '%',
                transform: vertical ? 'translateX(-' + crossAxis + '%)' : 'translateY(-' + crossAxis + '%)'
              }}
            >
              {body(c, i)}
            </div>
          )
        })}
      </div>}
      {n.announce && (
        <div className="caption-reader" aria-live="polite" aria-atomic="true">
          {rows.map(({ c }) => [c.speaker, c.text].filter(Boolean).join(' · ')).join(' · ')}
        </div>
      )}
      {!!visible.length && (
        <div
          className={'subtitle dual-subtitles' + (s.prefs.highContrastCaptions ? ' strong-captions' : '')}
          aria-live="off"
          ref={watchCaption}
          style={{ fontSize: s.prefs.subtitleSize }}
        >
          {visible.map(({ c, i }, index) => (
            <div className={i ? 'secondary-caption' : ''} key={index}>
              {c.image ? <img src={c.image} alt="" /> : body(c, i)}
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function voiceColor(speaker: string) {
  let hue = 0
  for (const c of speaker) hue = (hue * 31 + c.charCodeAt(0)) % 360
  return 'hsl(' + hue + ' 90% 80%)'
}

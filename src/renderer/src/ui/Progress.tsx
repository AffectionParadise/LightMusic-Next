import { ExactValue } from './ExactValue'
import { Layer } from './Popups'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { duration, timestamp } from '../../../shared/model'
import { currentLine } from '../../../core/lyrics'
import type { Shared } from '../App'
import { rangePosition, rangeStyle } from './Inputs'
import { media, role } from '../audio/audio'

type Drag = { session: number; time: number } | null
type Props = Shared & {
  time: number
  total: number
  video: boolean
  drag: Drag
  dragTo: (drag: Drag) => void
}
export function Progress({ s, send, set, en, time, total: length, video, drag, dragTo }: Props) {
  const total = Number.isFinite(length) && length > 0 ? length : 0
  const p = s.prefs,
    session = s.session
  const pos = drag?.session === session ? drag.time : time
  const input = useRef<HTMLInputElement>(null)
  const owner = useRef<number | null>(null)
  const [hover, preview] = useState<number | null>(null)
  const [pending, hold] = useState<number | null>(null)
  const shown = drag ? pos : (pending ?? pos)
  const target = drag ? pos : hover
  const ratio = (v: number) => Math.min(1, Math.max(0, v / (total || 1)))
  const percent = (v: number) => 100 * ratio(v) + '%'
  const step = video ? p.videoSeek : p.seekStep
  const remaining = video ? p.videoRemaining : p.remaining
  const buffered: string[] = []
  if (role === 'main' && total > 0) {
    const ranges = media.buffered
    for (let i = 0; i < ranges.length; i++) {
      const a = percent(ranges.start(i)),
        b = percent(ranges.end(i))
      buffered.push(
        'linear-gradient(to right, transparent ' +
          a +
          ', var(--buffer-color) ' +
          a +
          ' ' +
          b +
          ', transparent ' +
          b +
          ')'
      )
    }
  }
  const bar = {
    ...rangeStyle(ratio(shown)),
    '--buffered': buffered.join(',') || 'none',
    '--preview-fraction': ratio(target ?? 0)
  } as CSSProperties
  function seek(v: number) {
    if (!total) return
    const next = Math.max(0, Math.min(total, v))
    hold(next)
    send({ type: 'seek', session, time: next })
  }
  function at(e: PointerEvent<HTMLInputElement>) {
    return rangePosition(e) * total
  }
  function cancel() {
    const id = owner.current
    owner.current = null
    if (id !== null && input.current?.hasPointerCapture(id)) input.current.releasePointerCapture(id)
    preview(null)
    dragTo(null)
  }
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape' || owner.current === null) return
      e.preventDefault()
      e.stopPropagation()
      cancel()
    }
    document.addEventListener('keydown', escape, true)
    window.addEventListener('blur', cancel)
    return () => {
      document.removeEventListener('keydown', escape, true)
      window.removeEventListener('blur', cancel)
      if (owner.current !== null) dragTo(null)
      owner.current = null
    }
  }, [session])
  useEffect(() => {
    hold(null)
    preview(null)
  }, [session])
  useEffect(() => {
    if (pending === null) return
    const timeout = window.setTimeout(() => hold(null), 1000)
    return () => clearTimeout(timeout)
  }, [pending])
  useEffect(() => {
    if (pending !== null && Math.abs(time - pending) < 0.45) hold(null)
  }, [time, pending])
  const lyric = target === null ? '' : s.lines[currentLine(s.lines, target + p.offset)]?.text
  return (
    <div className="progress">
      <small>
        <ExactValue
          key={session}
          value={Math.round(shown * 100) / 100}
          display={timestamp(shown)}
          min={0}
          max={total}
          step={0.01}
          disabled={!total}
          unit="s"
          label={en ? 'Position in seconds' : '播放位置（秒）'}
          change={seek}
        />
      </small>
      <div className="seek-rail" style={bar} data-hover={(!!total && !drag && hover !== null) || undefined}>
        <input
          ref={input}
          type="range"
          aria-label="Progress"
          disabled={!total}
          aria-valuetext={timestamp(shown)}
          min={0}
          max={total || 1}
          step=".01"
          value={shown}
          onPointerDown={(e) => {
            if (e.button !== 0 || !e.isPrimary || !total) return
            e.preventDefault()
            e.currentTarget.focus({ preventScroll: true })
            e.currentTarget.setPointerCapture(e.pointerId)
            owner.current = e.pointerId
            hold(null)
            dragTo({ session, time: at(e) })
          }}
          onPointerMove={(e) => {
            if (owner.current === e.pointerId) dragTo({ session, time: at(e) })
            else if (owner.current === null) preview(at(e))
          }}
          onPointerLeave={() => preview(null)}
          onChange={(e) => {
            if (owner.current === null) seek(+e.currentTarget.value)
          }}
          onPointerUp={(e) => {
            if (owner.current !== e.pointerId) return
            if (drag?.session === session) seek(at(e))
            cancel()
          }}
          onPointerCancel={cancel}
          onLostPointerCapture={() => {
            if (owner.current !== null) cancel()
          }}
          onKeyDown={(e) => {
            if (e.key === 'PageUp' || e.key === 'PageDown') {
              e.preventDefault()
              e.stopPropagation()
              seek(shown + (e.key === 'PageUp' ? 5 : -5) * step)
              return
            }
            if (
              e.key === 'ArrowLeft' ||
              e.key === 'ArrowRight' ||
              e.key === 'ArrowUp' ||
              e.key === 'ArrowDown'
            ) {
              e.preventDefault()
              e.stopPropagation()
              seek(shown + (['ArrowLeft', 'ArrowDown'].includes(e.key) ? -step : step))
            }
          }}
        />
        <Layer>
          {total > 0 && target !== null && (
            <div
              className="tip"
              role="tooltip"
              style={{ '--preview-fraction': ratio(target) } as CSSProperties}
            >
              <strong>{timestamp(target)}</strong> <span>{lyric || duration(total)}</span>
            </div>
          )}
        </Layer>
      </div>
      <button
        className="time"
        data-tip={en ? 'Toggle remaining time' : '切换剩余时间'}
        onClick={() => set(video ? { videoRemaining: !remaining } : { remaining: !remaining })}
      >
        {remaining && total > 0 ? '−' + timestamp(Math.max(0, total - shown)) : duration(total)}
      </button>
    </div>
  )
}

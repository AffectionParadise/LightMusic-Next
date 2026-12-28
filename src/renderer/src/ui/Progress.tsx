import { songSections } from '../../../shared/songSections'
import { sectionAt, sectionLabel } from './SongSections'
import { useProgressViews } from './ProgressSections'
import { useProgressMotion } from './useProgressMotion'
import { ExactValue } from './ExactValue'
import { Layer } from './Popups'
import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { duration, timestamp, type Command, type Prefs, type State } from '../../../shared/model'
import { currentLine } from '../../../core/lyrics'
import { rangePosition } from './Inputs'
import { rangeStyle, snapToDevicePixel } from './rangeStyle'
import { role } from '../audio/audio'
import { seekBuffer } from '../audio/seekBuffer'

type Drag = { session: number; time: number; pendingFrom?: number } | null
type Props = {
  s: Pick<State, 'session' | 'playing' | 'stopping' | 'lines' | 'songSections'> & {
    prefs: Pick<Prefs, 'remaining' | 'videoRemaining' | 'seekStep' | 'videoSeek' | 'offset'> & Partial<Pick<Prefs, 'showSectionSeek'>>
  }
  send: (command: Extract<Command, { type: 'seek' }>) => void
  set: (prefs: Partial<Prefs>) => void
  en: boolean
  time: number
  total: number
  video: boolean
  smooth?: boolean
  readOnly?: boolean
  drag: Drag
  dragTo: (drag: Drag) => void
}
export function Progress({ liveFm, ...props }: Props & { liveFm: boolean }) {
  if (!liveFm) return <SeekProgress {...props} />
  return <LiveProgress key={props.s.session} {...props} />
}

function LiveProgress({ en, s, time }: Props) {
  const latest = useRef(time)
  const [waiting, setWaiting] = useState(false)
  useEffect(() => { latest.current = time }, [time])
  useEffect(() => {
    if (!s.playing) return
    let last = latest.current
    const check = window.setInterval(() => {
      setWaiting(latest.current === last)
      last = latest.current
    }, 1600)
    return () => window.clearInterval(check)
  }, [s.playing])
  return (
    <div className="progress xm-progress" role="status">
      <strong>{en ? 'Live FM' : 'FM 直播'}</strong>
      <span>{!s.playing ? (en ? 'Paused' : '已暂停') : waiting ? (en ? 'Buffering…' : '正在缓冲…') : (en ? 'On air' : '正在直播')}</span>
    </div>
  )
}

const SeekBuffer = memo(function SeekBuffer({ session, total }: { session: number; total: number }) {
  const source = useSyncExternalStore(seekBuffer.subscribe, seekBuffer.read)
  const buffered = []
  if (source?.session === session && total > 0) {
    const { ranges } = source
    for (let i = 0; i < ranges.length; i++) {
      const start = Math.max(0, ranges.start(i) / total)
      const end = Math.min(1, ranges.end(i) / total)
      if (end > start) {
        buffered.push(<i key={i} style={{ left: start * 100 + '%', width: (end - start) * 100 + '%' }} />)
      }
    }
  }
  return <span className="seek-buffer" aria-hidden="true">{buffered}</span>
})

function SeekProgress({
  s,
  send,
  set,
  en,
  time,
  total: length,
  video,
  drag,
  dragTo,
  readOnly = false,
  smooth = false
}: Props) {
  const total = Number.isFinite(length) && length > 0 ? length : 0
  const p = s.prefs,
    session = s.session
  const position = drag?.session === session ? drag : null
  const shown = position?.time ?? time
  const pending = position?.pendingFrom !== undefined ? position : null
  const dragging = !!position && !pending
  const input = useRef<HTMLInputElement>(null)
  const owner = useRef<number | null>(null)
  const move = useRef({ frame: 0, clientX: 0, clientY: 0 })
  function cancelMove() {
    if (move.current.frame) cancelAnimationFrame(move.current.frame)
    move.current.frame = 0
  }
  const [hover, preview] = useState<number | null>(null)
  useProgressMotion(input, session, shown, total, smooth && s.playing && !s.stopping && !position)
  const target = dragging ? shown : hover
  const hitWindow = useRef(0)
  const parts = useMemo(
    () => (!video && total ? songSections(s.songSections, total) : []),
    [video, total, s.songSections]
  )
  const currentPart = sectionAt(parts, shown, 0.5)
  const focus = target == null ? currentPart : sectionAt(parts, target, hitWindow.current)
  const description = useMemo(() => {
    if (!parts.length) return
    return parts.map((part) => sectionLabel(part, en)).join(', ') +
      (en ? '. Shift + Left or Right to jump between starts.' : '。按 Shift 加左右方向键定位片段起点。')
  }, [parts, en])
  const ratio = (v: number) => Math.min(1, Math.max(0, v / (total || 1)))
  const step = video ? p.videoSeek : p.seekStep
  const remaining = video ? p.videoRemaining : p.remaining
  const bar = {
    ...rangeStyle(ratio(shown)),
    '--preview-width': snapToDevicePixel(2) + 'px',
    '--preview-fraction': ratio(target ?? 0)
  } as CSSProperties
  function seek(v: number) {
    if (!total || readOnly || !Number.isFinite(v)) return
    const next = Math.max(0, Math.min(total, v))
    // 解码器确认前歌词预览和滑块保持同一目标，松开指针不能恢复旧时钟。
    dragTo({ session, time: next, pendingFrom: time })
    send({ type: 'seek', session, time: next })
  }
  const slots = useProgressViews(input, role === 'main' && !video, session, {
    en, time: shown, total, parts, focus, seek, showSectionSeek: p.showSectionSeek, disabled: readOnly || !total || dragging
  })
  function at(e: Parameters<typeof rangePosition>[0]) {
    if (parts.length) hitWindow.current = 5 * total / Math.max(1, e.currentTarget.clientWidth)
    return rangePosition(e) * total
  }
  function release() {
    cancelMove()
    const id = owner.current
    owner.current = null
    if (id !== null && input.current?.hasPointerCapture(id)) input.current.releasePointerCapture(id)
    preview(null)
  }
  function cancel() {
    release()
    dragTo(null)
  }
  useEffect(() => {
    const document = input.current!.ownerDocument
    const window = document.defaultView!
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape' || owner.current === null) return
      e.preventDefault()
      e.stopPropagation()
      cancel()
    }
    document.addEventListener('keydown', escape, true)
    window.addEventListener('blur', cancel)
    window.addEventListener('resize', cancel)
    document.addEventListener('visibilitychange', cancel)
    const stop = window.light?.onMainVisible?.((visible) => {
      if (!visible) cancel()
    })
    return () => {
      stop?.()
      cancelMove()
      window.removeEventListener('resize', cancel)
      document.removeEventListener('visibilitychange', cancel)
      document.removeEventListener('keydown', escape, true)
      window.removeEventListener('blur', cancel)
      dragTo(null)
      owner.current = null
    }
  }, [session])
  useEffect(() => {
    preview(null)
  }, [session])
  useEffect(() => {
    if (pending === null) return
    const timeout = window.setTimeout(() => dragTo(null), 1000)
    return () => clearTimeout(timeout)
  }, [pending, dragTo])
  useEffect(() => {
    // 短距离跳转在新时钟首次到达前可能已落在容差范围。
    if (!pending || (time === pending.pendingFrom && time !== pending.time)) return
    if (Math.abs(time - pending.time) < 0.45) dragTo(null)
  }, [time, pending, dragTo])
  const lyric = target === null ? '' : s.lines[currentLine(s.lines, target + p.offset)]?.text
  return (
    <div className="progress">
      {slots.leading}
      <small>
        <ExactValue
          key={session}
          value={Math.round(shown * 100) / 100}
          display={timestamp(shown)}
          min={0}
          max={total}
          step={0.01}
          disabled={!total || readOnly}
          unit="s"
          label={en ? 'Position in seconds' : '播放位置（秒）'}
          change={seek}
        />
      </small>
      <div className="seek-rail" style={bar} data-hover={(!!total && !dragging && hover !== null) || undefined}>
        <SeekBuffer session={session} total={total} />
        {slots.layers}
        <input
          ref={input}
          type="range"
          aria-label={en ? 'Progress' : '播放进度'}
          disabled={!total || readOnly}
          data-dragging={dragging || undefined}
          aria-description={description}
          aria-valuetext={timestamp(shown) + (currentPart ? ' · ' + sectionLabel(currentPart, en) : '')}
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
            dragTo({ session, time: at(e) })
          }}
          onPointerMove={(e) => {
            if (owner.current === e.pointerId) {
              // 高频指针可在两帧间跨过多句，只展示末次采样。松开时按准确坐标提交并取消排队预览。
              move.current.clientX = e.clientX
              move.current.clientY = e.clientY
              if (!move.current.frame) {
                move.current.frame = requestAnimationFrame(() => {
                  move.current.frame = 0
                  const currentTarget = input.current
                  if (owner.current !== null && currentTarget) {
                    const { clientX, clientY } = move.current
                    dragTo({ session, time: at({ currentTarget, clientX, clientY }) })
                  }
                })
              }
            } else if (owner.current === null) preview(at(e))
          }}
          onPointerLeave={() => preview(null)}
          onChange={(e) => {
            if (owner.current === null) seek(+e.currentTarget.value)
          }}
          onPointerUp={(e) => {
            if (owner.current !== e.pointerId) return
            if (!dragging) return cancel()
            seek(at(e))
            release()
          }}
          onPointerCancel={cancel}
          onLostPointerCapture={() => {
            if (owner.current !== null) cancel()
          }}
          onKeyDown={(e) => {
            if (e.shiftKey && parts.length && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
              e.preventDefault()
              e.stopPropagation()
              const next = e.key === 'ArrowRight'
                ? parts.find((part) => part.start > shown + 0.1)
                : parts.findLast((part) => part.start < shown - 0.1)
              if (next) seek(next.start)
              return
            }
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
              data-section={focus?.kind}
              role="tooltip"
              style={{ '--preview-fraction': ratio(target) } as CSSProperties}
            >
              <strong>{timestamp(target)}</strong>
              {focus && <em>{sectionLabel(focus, en)}</em>}
              {(lyric || !focus) && <span>{lyric || duration(total)}</span>}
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
      {slots.trailing}
    </div>
  )
}

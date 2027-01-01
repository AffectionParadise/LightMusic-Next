import {
  useState,
  useRef,
  useLayoutEffect,
  useMemo,
  type CSSProperties,
  type ReactNode,
  useEffect
} from 'react'
import type { Shared } from '../../lib/appContract'
import { useReadingLine } from './useReadingLine'
import { active } from '../../../../shared/model'
import { useMotion, useVocalFrame } from './useVocalFrame'
import { introCountdown, lineEnd } from '../../../../core/lyrics'
import { DesktopLyricView } from './DesktopLyricView'
import { trackDesktopDrag } from './desktopDrag'
import { usePreviewExit } from '../../lib/Interactions'
import { api } from '../../audio/audio'
import { deskHeight, deskToolbarTimings } from '../../../../core/desktop'
import { Hints } from '../../ui/Tooltip'
import { Layer } from '../../ui/Popups'
import { Icon } from '../../ui/Controls'
import { DesktopToolbar } from './DesktopToolbar'
import './desktop.css'
export { DesktopChoices } from './DesktopToolbar'
export { DesktopLyricView, DesktopLyricPreview } from './DesktopLyricView'

// 音频窗口每 40 毫秒发布真实媒体时间，仅在连续采样间短暂外推，停滞、跳转和暂停优先。
function useDeskClock(time: number, session: number, speed: number, running: boolean) {
  const [frame, setFrame] = useState(time)
  const prev = useRef({ time, session })
  useLayoutEffect(() => {
    const last = prev.current
    prev.current = { time, session }
    if (!running || last.session !== session || time <= last.time || time - last.time > 0.3) {
      setFrame(time)
      return
    }
    const start = performance.now()
    let id = 0
    const draw = (now: number) => {
      const elapsed = Math.max(0, now - start)
      const at = time + Math.min(64, elapsed) * 0.001 * speed
      setFrame((old) => (old > at && old - at < 0.05 * speed ? old : at))
      if (elapsed < 64) id = requestAnimationFrame(draw)
    }
    id = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(id)
  }, [time, session, running, speed])
  return running && Math.abs(time - frame) < 0.14 ? frame : time
}

type LiveProps = Pick<Shared, 's'> & { time: number; total: number }
function LiveLyrics({ s, time, total, reader }: LiveProps & { reader: ReturnType<typeof useReadingLine> }) {
  const p = s.prefs
  const song = active(s)
  const reduce = useMotion(p).lyrics
  const clock = useDeskClock(time, s.session, p.speed, s.playing && s.desktop && !reduce)
  const now = clock + p.offset
  const vocals = useVocalFrame(s.lines, now)
  const index = reader.reading ? reader.index : vocals.anchor
  const group = s.lines[index]
  const line = group && vocals.active.has(group) ? group : (vocals.active.values().next().value ?? group)
  const partner = s.lines[vocals.leads[1]] ?? [...vocals.active].find((v) => v !== line && !v.kind)
  // 当前倒计时一旦出现就固定圆点数。暂停、恢复不重读，换曲或跳出倒计时区间后再取新值。
  const [intro, hold] = useState<{ session: number; seconds: typeof p.deskCountdownSeconds }>()
  const seconds = intro?.session === s.session ? intro.seconds : p.deskCountdownSeconds
  const countdown = p.deskCountdown ? introCountdown(s.lines, now, seconds) : undefined
  if (countdown && s.playing && intro?.session !== s.session) hold({ session: s.session, seconds })
  else if (intro && (!countdown || s.session !== intro.session)) hold(undefined)
  const bilingual = useMemo(
    () =>
      p.deskMode === 'dual' &&
      s.lines.some(
        (l, i) =>
          l.backing?.length ||
          l.side ||
          (l.time >= 0 && (l.endTime ?? 0) > s.lines[i + 1]?.time) ||
          l.roman ||
          (p.translation && l.sub)
      ),
    [s.lines, p.deskMode, p.translation]
  )
  return (
    <DesktopLyricView
      p={reduce === p.reduce ? p : { ...p, reduce }}
      page={reader.reading ? reader.page : undefined}
      session={s.session}
      partner={partner}
      time={now}
      playing={s.playing}
      countdown={s.playing ? countdown : undefined}
      countdownSeconds={seconds}
      line={line?.text && line.kind !== 'instrumental' ? line : undefined}
      next={s.lines[index + 1]}
      title={song?.title || 'LightMusic'}
      artist={song?.artist}
      end={line?.endTime ?? lineEnd(s.lines, index, total, p.offset)}
      all={s.lines}
      bilingual={bilingual}
    />
  )
}

export function DesktopLyrics({
  s,
  time,
  total,
  style,
  children,
  en,
  set,
  send
}: LiveProps & Pick<Shared, 'set' | 'send' | 'en'> & { style: CSSProperties; children: ReactNode }) {
  const p = s.prefs
  const [under, setUnder] = useState(false)
  const [hint, showHint] = useState(false)
  const locked = useRef(p.lock)
  useEffect(() => {
    const announce = p.lock && !locked.current && s.desktop
    locked.current = p.lock
    showHint(announce)
    if (!announce) return
    const timer = window.setTimeout(() => showHint(false), 2600)
    return () => clearTimeout(timer)
  }, [p.lock, s.desktop])
  const [shown, show] = useState(false)
  const [expanded, expand] = useState(false)
  const [dragging, drag] = useState<Pick<CSSProperties, 'width' | 'height'> | null>(null)
  const pointer = useRef<{ id: number; stop: () => void } | null>(null)
  const hover = useRef(0)
  const timings = useRef(deskToolbarTimings[p.deskToolbarResponse])
  const root = useRef<HTMLDivElement>(null)
  const reader = useReadingLine(s.lines, s.session, en, p.lock)
  const editing = shown && !p.lock && s.desktop
  const options = editing && expanded
  // 指针离开异形区域前可能已激活其他原生窗口，仍保留正常退场动画。
  const resumeOnMove = useRef(false)
  usePreviewExit(s.desktop && !p.lock, () => {
    // 系统返回同一阅读条时可能没有进入事件，待指针重新移动再显示工具。
    resumeOnMove.current = true
    leave()
  })
  function dismiss() {
    clearTimeout(hover.current)
    expand(false)
    show(false)
  }
  useLayoutEffect(() => {
    const stop = api.onDeskSide(setUnder)
    api.desk({ type: 'idle' })
    return () => {
      clearTimeout(hover.current)
      pointer.current?.stop()
      stop()
    }
  }, [])
  useLayoutEffect(() => {
    if (p.lock || !s.desktop) {
      dismiss()
      pointer.current?.stop()
      pointer.current = null
      drag(null)
    }
  }, [p.lock, s.desktop])
  // 原生区域缩小前留出退场时间。
  const previous = useRef(0)
  useLayoutEffect(() => {
    const size = options ? 2 : editing ? 1 : 0
    function apply() {
      previous.current = size
      api.desk({ type: options ? 'options' : editing ? 'tools' : 'idle' })
    }
    if (size >= previous.current || p.reduce || !s.desktop || p.lock) apply()
    else {
      const timer = window.setTimeout(apply, 165)
      return () => clearTimeout(timer)
    }
  }, [editing, options, p.reduce, s.desktop, p.lock])
  function enter() {
    resumeOnMove.current = false
    clearTimeout(hover.current)
    timings.current = deskToolbarTimings[p.deskToolbarResponse]
    if (!editing && !p.lock) hover.current = window.setTimeout(() => show(true), timings.current.enter)
  }
  function reveal() {
    resumeOnMove.current = false
    clearTimeout(hover.current)
    show(true)
  }
  function leave(respectFocus = true) {
    clearTimeout(hover.current)
    if (dragging) return
    // 直接离开时 React 先收到移出事件，文档稍后才清除键盘模式，宽限期后再检查一次。
    hover.current = window.setTimeout(() => {
      if (!respectFocus || !document.hasFocus() || !root.current?.matches('[data-list-keys] :has(:focus-visible)'))
        dismiss()
    }, timings.current.leave)
  }
  return (
    <div
      ref={root}
      className={[
        'desktop',
        'corners-' + p.corners,
        p.lock && 'locked',
        p.reduce && 'reduce',
        under && 'under',
        editing && 'editing',
        dragging && 'moving'
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ ...style, ...dragging, '--reading-height': deskHeight(p) + 'px' } as CSSProperties}
      onPointerEnter={enter}
      onPointerMove={() => {
        if (dragging || p.lock || !s.desktop) return
        if (resumeOnMove.current) enter()
        else if (editing) clearTimeout(hover.current)
      }}
      onPointerLeave={() => leave()}
      onKeyDownCapture={(e) => {
        // 扩大原生区域后指针可能在按 Esc 前已离开，关闭菜单不能取消待执行的退出或固定启动按钮。
        if (e.key === 'Escape' && options && resumeOnMove.current) leave(false)
        else reveal()
      }}
      onFocusCapture={(e) => {
        // 从菜单项返回启动按钮属于内部焦点移动。
        if (!e.currentTarget.contains(e.relatedTarget)) reveal()
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget) && !e.currentTarget.matches(':hover')) leave()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          if (expanded) expand(false)
          else {
            ;(document.activeElement as HTMLElement)?.blur()
            dismiss()
          }
        }
      }}
    >
      <Hints delay={p.tooltipDelay} />
      <Layer>
        {hint && p.lock && (
          <div className="desk-lock-hint" role="status">
            <Icon name="lock" />
            {en ? 'Unlock via Lyric options or the tray' : '已锁定，可从歌词选项或托盘解锁'}
          </div>
        )}
      </Layer>
      {!p.lock && (
        <DesktopToolbar p={p} en={en} set={set} send={send} expanded={options} expand={expand}>
          {children}
        </DesktopToolbar>
      )}
      <div
        className="desk-reading"
        {...reader.props}
        onPointerDown={(e) => {
          if (e.button !== 0 || p.lock || !s.desktop || !e.isPrimary || pointer.current) return
          e.preventDefault()
          clearTimeout(hover.current)
          show(true)
          e.currentTarget.setPointerCapture(e.pointerId)
          pointer.current = {
            id: e.pointerId,
            stop: trackDesktopDrag(e.currentTarget, e.pointerId, point => api.desk({ type: 'drag', ...point }))
          }
          const edge = (e.target as HTMLElement).dataset.edge
          // 系统换屏的尺寸通知与 Chromium 的像素比可能相差几帧。移动期间保留歌词画布，
          // 防止注音、底边定位和高亮按临时视口重排。拖柄调整宽度仍实时跟手。
          const canvas = !edge && root.current?.getBoundingClientRect()
          drag(canvas ? { width: canvas.width, height: canvas.height } : {})
          api.desk({
            type: edge === 'left' || edge === 'right' ? edge : 'move',
            x: e.screenX,
            y: e.screenY
          })
        }}
        onLostPointerCapture={(e) => {
          if (pointer.current?.id !== e.pointerId) return
          pointer.current.stop()
          pointer.current = null
          api.desk({ type: 'end' })
          drag(null)
          if (!root.current?.matches(':hover')) hover.current = window.setTimeout(dismiss, timings.current.leave)
        }}
      >
        <LiveLyrics s={s} time={time} total={total} reader={reader} />
        {!p.lock && (
          <>
            <i className="desk-grip" data-edge="left" />
            <i className="desk-grip" data-edge="right" />
          </>
        )}
      </div>
    </div>
  )
}

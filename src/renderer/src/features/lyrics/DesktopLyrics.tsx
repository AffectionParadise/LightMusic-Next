import { usePreviewExit } from '../../lib/Interactions'
import { Hints, iconHint } from '../../ui/Tooltip'
import { useReadingLine } from './useReadingLine'
import { settingHelp } from '../settings/settingHelp'
import { SettingExplanation } from '../settings/SettingExplanation'
import { useLyricFont } from './useLyricFont'
import { Layer } from '../../ui/Popups'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode
} from 'react'
import { active, defaults, type Prefs } from '../../../../shared/model'
import type { Shared } from '../../App'
import { useMotion, useVocalFrame } from './useVocalFrame'
import { introCountdown, lineEnd, type Line } from '../../../../core/lyrics'
import { deskHeight } from '../../../../core/desktop'
import { api } from '../../audio/audio'
import './desktop.css'
import { Icon, PlaybackToggleIcon, Segments } from '../../ui/Controls'
import { DeskLine } from './DeskLine'

export function DesktopChoices({
  en,
  p,
  set,
  explain
}: Pick<Shared, 'en' | 'set'> & { p: Prefs; explain?: boolean }) {
  const cn = (a: string, b: string) => (en ? b : a)
  const choices = (
    key: 'deskMode' | 'deskAlign' | 'deskBackground',
    title: string,
    values: string[],
    items: string[]
  ) => {
    const control = (
      <div className="desk-choice" data-tip={explain ? undefined : settingHelp(key, en)}>
        <span>{title}</span>
        <Segments
          label={title}
          items={items}
          value={values.indexOf(p[key])}
          change={(i) => set({ [key]: values[i] })}
        />
      </div>
    )
    return explain ? (
      <SettingExplanation pref={key} title={title} en={en}>
        {control}
      </SettingExplanation>
    ) : (
      control
    )
  }
  return (
    <>
      {choices(
        'deskMode',
        cn('布局', 'Layout'),
        ['single', 'dual', 'next'],
        en ? ['Single', 'Bilingual', 'Next'] : ['单行', '双语', '跟唱']
      )}
      {choices(
        'deskAlign',
        cn('对齐', 'Align'),
        ['left', 'center', 'right'],
        en ? ['Left', 'Center', 'Right'] : ['靠左', '居中', '靠右']
      )}
      {choices(
        'deskBackground',
        cn('背景', 'Backdrop'),
        ['clear', 'soft', 'contrast'],
        en ? ['Clear', 'Soft', 'Contrast'] : ['透明', '柔和', '高对比']
      )}
    </>
  )
}

function DesktopToolbar({
  expanded,
  expand,
  p,
  en,
  set,
  send,
  children
}: Pick<Shared, 'set' | 'send' | 'en'> & {
  p: Prefs
  children: ReactNode
  expanded: boolean
  expand: (open: boolean) => void
}) {
  const more = useRef<HTMLButtonElement>(null)
  const cn = (a: string, b: string) => (en ? b : a)
  return (
    <div
      className="desk-tools"
      role="toolbar"
      aria-label={cn('桌面歌词工具栏', 'Desktop lyrics')}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && expanded) {
          e.preventDefault()
          e.stopPropagation()
          expand(false)
          more.current?.focus()
        }
      }}
    >
      <div className="desk-bar">
        <div className="desk-font">
          <button
            className="btn"
            {...iconHint(cn('缩小字号', 'Smaller text'))}
            disabled={p.deskSize <= 16}
            onClick={() => set({ deskSize: Math.max(16, p.deskSize - 2) })}
          >
            <Icon name="deskSmaller" />
          </button>
          <button
            className="btn desk-reset-size"
            aria-label={cn('恢复默认字号', 'Reset text size') + ' · ' + p.deskSize}
            data-tip={cn('恢复默认字号', 'Reset text size')}
            onClick={() => set({ deskSize: defaults.deskSize })}
          >
            <span>{p.deskSize}</span>
          </button>
          <button
            className="btn"
            {...iconHint(cn('放大字号', 'Larger text'))}
            disabled={p.deskSize >= 70}
            onClick={() => set({ deskSize: Math.min(70, p.deskSize + 2) })}
          >
            <Icon name="deskLarger" />
          </button>
        </div>
        <div className="desk-playback">{children}</div>
        <div className="desk-actions">
          <button
            className="btn"
            aria-label={p.deskTop ? cn('取消置顶', 'Unpin') : cn('置顶', 'Keep on top')}
            data-tip={p.deskTop ? cn('取消置顶', 'Unpin') : cn('置顶', 'Keep on top')}
            aria-pressed={p.deskTop}
            onClick={() => set({ deskTop: !p.deskTop })}
          >
            <Icon name={p.deskTop ? 'unpinWindow' : 'pinWindow'} />
          </button>
          <button
            className="btn"
            ref={more}
            aria-expanded={expanded}
            {...iconHint(cn('显示选项', 'Display options'))}
            onClick={() => expand(!expanded)}
          >
            <Icon name="deskOptions" />
          </button>
          <button
            className="btn"
            aria-label={cn('锁定', 'Lock')}
            data-tip={cn('锁定', 'Lock')}
            onClick={() => set({ lock: true })}
          >
            <Icon name="lock" />
          </button>
          <button className="btn" {...iconHint(cn('关闭', 'Close'))} onClick={() => send({ type: 'desktop' })}>
            <Icon name="close" />
          </button>
        </div>
      </div>
      <Layer>
        {expanded && (
          <div className="desk-choices">
            <DesktopChoices en={en} p={p} set={set} />
            <button type="button" className="pill" onClick={() => { expand(false); send({ type: 'musicAccounts' }) }}>
              <Icon name="users" size={16} />
              {cn('在主窗口管理音源账号', 'Manage music accounts in main window')}
            </button>
          </div>
        )}
      </Layer>
    </div>
  )
}

// The audio window publishes actual media times every 40 ms. Only extrapolate
// briefly between consecutive samples; stalls, seeks and pauses must win.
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
  const countdown = p.deskCountdown && s.playing ? introCountdown(s.lines, now) : undefined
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
      countdown={countdown}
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
  const [dragging, drag] = useState(false)
  const hover = useRef(0)
  const root = useRef<HTMLDivElement>(null)
  const reader = useReadingLine(s.lines, s.session, en, p.lock)
  const editing = shown && !p.lock && s.desktop
  const options = editing && expanded
  // Activation can move directly to a different native window before the
  // pointer leaves this shaped region. Preserve the usual exit animation.
  const resumeOnMove = useRef(false)
  usePreviewExit(s.desktop && !p.lock, () => {
    // The system can return to this same reading strip without sending
    // pointerenter. Require fresh movement before showing the tools again.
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
      stop()
    }
  }, [])
  useLayoutEffect(() => {
    if (p.lock || !s.desktop) {
      dismiss()
      drag(false)
    }
  }, [p.lock, s.desktop])
  // Leave room for the exit transition before shrinking the native region.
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
    if (!editing && !p.lock) hover.current = window.setTimeout(() => show(true), 100)
  }
  function reveal() {
    resumeOnMove.current = false
    clearTimeout(hover.current)
    show(true)
  }
  function leave(respectFocus = true) {
    clearTimeout(hover.current)
    if (dragging) return
    // On a direct exit, React receives pointerout before the document's
    // pointerleave clears keyboard mode. Check again after the grace period.
    hover.current = window.setTimeout(() => {
      if (!respectFocus || !document.hasFocus() || !root.current?.matches('[data-list-keys] :has(:focus-visible)'))
        dismiss()
    }, 340)
  }
  return (
    <div
      ref={root}
      className={[
        'desktop',
        p.lock && 'locked',
        p.reduce && 'reduce',
        under && 'under',
        editing && 'editing',
        dragging && 'moving'
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ ...style, '--reading-height': deskHeight(p) + 'px' } as CSSProperties}
      onPointerEnter={enter}
      onPointerMove={() => {
        if (dragging || p.lock || !s.desktop) return
        if (resumeOnMove.current) enter()
        else if (editing) clearTimeout(hover.current)
      }}
      onPointerLeave={() => leave()}
      onKeyDownCapture={(e) => {
        // Expanding the native region can move the pointer outside before Escape.
        // Closing that menu must not cancel the pending exit or pin its launcher.
        if (e.key === 'Escape' && options && resumeOnMove.current) leave(false)
        else reveal()
      }}
      onFocusCapture={(e) => {
        // Restoring the launcher from a menu item is an internal focus move.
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
      <Hints />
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
          if (e.button !== 0 || p.lock || !e.isPrimary) return
          e.preventDefault()
          clearTimeout(hover.current)
          show(true)
          drag(true)
          e.currentTarget.setPointerCapture(e.pointerId)
          const edge = (e.target as HTMLElement).dataset.edge
          api.desk({
            type: edge === 'left' || edge === 'right' ? edge : 'move',
            x: e.screenX,
            y: e.screenY
          })
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId) || p.lock) return
          api.desk({ type: 'drag', x: e.screenX, y: e.screenY, horizontal: e.shiftKey })
        }}
        onLostPointerCapture={() => {
          api.desk({ type: 'end' })
          drag(false)
          if (!root.current?.matches(':hover')) hover.current = window.setTimeout(dismiss, 340)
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

type Frame = {
  page?: ReturnType<typeof useReadingLine>['page']
  partner?: Line
  line?: Line
  next?: Line
  title: string
  artist?: string
  time: number
  end: number
  session: number
  playing?: boolean
  countdown?: string
}
const wordBreaks = new Intl.Segmenter(undefined, { granularity: 'word' })
// Split only translated subtitles. The upcoming original always uses one row.
// Measure the requested size, so fitting the second row cannot toggle the split.
function Subtitle({ frame, p }: { frame: Frame; p: Prefs }) {
  const { line, next, time, end } = frame
  const bilingual = p.deskMode === 'dual'
  const translation = bilingual && p.translation ? line?.sub : undefined
  const roman = bilingual ? line?.roman : undefined
  const both = !!(roman && translation)
  const text = (bilingual ? roman || translation : next?.text) || ''
  const timed = bilingual && text ? (roman ? line?.romanWords : line?.subWords) : undefined
  const container = useRef<HTMLDivElement>(null)
  const typeface = useLyricFont(p)
  const [split, wrap] = useState(0)
  useLayoutEffect(() => {
    if (!text || !bilingual || both || timed?.length) {
      wrap(0)
      return
    }
    const el = container.current!
    const ctx = document.createElement('canvas').getContext('2d')
    if (!ctx) return
    const size = Math.max(14, p.deskSize * 0.53)
    ctx.font = '550 ' + size + 'px ' + getComputedStyle(el).fontFamily
    const width = ctx.measureText(text).width
    const measure = () => {
      if (width <= el.clientWidth) {
        wrap(0)
        return
      }
      let best = 0,
        error = width / 2,
        current = 0
      for (const { index, segment } of wordBreaks.segment(text)) {
        const diff = Math.abs(current - width / 2)
        if (diff < error) {
          best = index
          error = diff
        }
        if (current > width / 2) break
        current += ctx.measureText(segment).width
      }
      wrap(best)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [text, bilingual, both, p.deskSize, typeface, timed])
  const rows = useMemo(
    () =>
      roman && translation
        ? [
            { text: roman, words: timed ?? [], time: line?.time ?? time },
            { text: translation, words: line?.subWords ?? [], time: line?.time ?? time }
          ]
        : timed?.length
          ? [{ text, words: timed, time: timed[0].startTime }]
          : (split ? [text.slice(0, split).trimEnd(), text.slice(split).trimStart()] : [text]).map(
              (part) => ({
                text: part,
                furigana: bilingual ? undefined : next?.furigana,
                time: line?.time ?? time,
                words: []
              })
            ),
    [text, split, line?.time, timed, roman, translation, line?.subWords, bilingual, next?.furigana]
  )
  return (
    <div className={'desk-sub' + (rows.length > 1 ? ' two-rows' : '')} ref={container}>
      {rows.map((row, i) => (
        <DeskLine
          key={i}
          line={row}
          time={time}
          end={end}
          align={p.deskAlign}
          reduce={p.reduce}
          simulate={false}
          title=""
        />
      ))}
    </div>
  )
}
function Lines({ frame, p }: { frame: Frame; p: Prefs }) {
  const { line, time, end, title } = frame
  return (
    <div className="desk-lines">
      {p.deskTitle && line && (
        <small className="desk-title">
          <span className="desk-meter" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span>{title}</span>
          {frame.artist && <span>{frame.artist}</span>}
        </small>
      )}
      {frame.countdown ? (
        <div className="desk-dots" aria-label={frame.countdown}>
          {[0, 1, 2].map((i) => (
            <i key={i} className={i < frame.countdown!.split(' ').length ? 'lit' : ''} />
          ))}
        </div>
      ) : (
        <DeskLine
          align={line?.side === 'end' ? 'right' : line?.side === 'start' ? 'left' : p.deskAlign}
          simulate={p.deskSimulate}
          page={frame.page}
          line={line}
          time={time}
          title={title}
          end={end}
          reduce={p.reduce}
        />
      )}
      {p.deskMode !== 'single' && frame.partner ? (
        <div className="desk-sub desk-partner" data-agent={frame.partner.agent}>
          <DeskLine
            align={
              frame.partner.side === 'end' ? 'right' : frame.partner.side === 'start' ? 'left' : p.deskAlign
            }
            simulate={p.deskSimulate}
            line={frame.partner}
            time={time}
            end={frame.partner.endTime ?? end}
            title=""
            reduce={p.reduce}
          />
        </div>
      ) : !line && !frame.countdown && frame.artist ? (
        <div className="desk-sub idle-artist">{frame.artist}</div>
      ) : (
        p.deskMode !== 'single' && (line || p.deskMode === 'next') && <Subtitle frame={frame} p={p} />
      )}
    </div>
  )
}

// Measure the entire song once per size change. A missing translation must not
// move the primary baseline, and a wholly monolingual track needs no empty row.
export function DesktopLyricView({
  p,
  all,
  bilingual = true,
  ...frame
}: Frame & { p: Prefs; all?: Line[]; bilingual?: boolean }) {
  const previous = useRef(frame)
  const surface = useRef<HTMLDivElement>(null)
  const [outgoing, fade] = useState<Frame>()
  const [two, reserve] = useState(false)
  const { session, line, time } = frame
  const mode = p.deskMode === 'dual' && !bilingual ? 'single' : p.deskMode
  const prefs = mode === p.deskMode ? p : { ...p, deskMode: mode }
  const typeface = useLyricFont(p)
  const secondary = useMemo(
    () => (all && mode === 'dual' ? all.flatMap((l) => [l, ...(l.backing ?? [])]) : []),
    [mode, all]
  )
  const translations = useMemo(
    () =>
      secondary
        .map((l) =>
          l.roman ? (l.romanWords ? undefined : l.roman) : p.translation && !l.subWords ? l.sub : undefined
        )
        .filter((t): t is string => !!t),
    [secondary, p.translation]
  )
  useLayoutEffect(() => {
    if (p.translation && secondary.some((l) => l.roman && l.sub)) {
      reserve(true)
      return
    }
    if (!translations.length) {
      reserve(false)
      return
    }
    const view = surface.current!
    const ctx = document.createElement('canvas').getContext('2d')
    if (!ctx) return
    const size = Math.max(14, p.deskSize * 0.53)
    ctx.font = '550 ' + size + 'px ' + getComputedStyle(view).fontFamily
    const widest = translations.reduce((max, t) => Math.max(max, ctx.measureText(t).width), 0)
    const measure = () => reserve(widest > view.clientWidth - 2 * size)
    const observer = new ResizeObserver(measure)
    observer.observe(view)
    measure()
    return () => observer.disconnect()
  }, [translations, p.deskSize, typeface, secondary, p.translation])
  useLayoutEffect(() => {
    const last = previous.current
    if (
      !p.reduce &&
      line &&
      last.line &&
      last.next?.time === line.time &&
      last.session === session &&
      time >= last.time &&
      time - last.time <= 0.32
    ) {
      fade(last)
      const handle = window.setTimeout(() => fade(undefined), 195)
      return () => clearTimeout(handle)
    }
    fade(undefined)
  }, [session, line?.time, mode, p.reduce])
  useLayoutEffect(() => {
    previous.current = frame
  })

  // Different voices, annotations and the title may each have a different
  // alignment. Use their combined bounds for both the backing and native clip.
  useLayoutEffect(() => {
    const view = surface.current!
    const lines = view.querySelector<HTMLElement>(':scope > .desk-lines')!
    const selector = '.desk-text,.desk-title,.desk-dots,.idle-artist'
    const measure = () => {
      const box = view.getBoundingClientRect()
      // A translation can split after layout, adding a second text row.
      const bounds = Array.from(lines.querySelectorAll(selector), (el) =>
        el.getBoundingClientRect()
      ).filter((r) => r.width > 0)
      if (!box.width || !bounds.length) return
      const left = Math.min(...bounds.map((r) => r.left)) - box.left
      const right = Math.max(...bounds.map((r) => r.right)) - box.left
      const size = parseFloat(getComputedStyle(view).fontSize)
      const width = Math.min(
        box.width,
        Math.max(150, Math.ceil(right - left + Math.max(36, size * 1.1) + 6))
      )
      const x = Math.max(0, Math.min(box.width - width, (left + right - width) / 2))
      view.style.setProperty('--ink-x', x + 'px')
      view.style.setProperty('--ink-width', width + 'px')
      if (session !== -1) {
        api.desk({
          type: 'ink',
          x: Math.max(0, Math.floor(box.left + x) - 12),
          width: Math.ceil(width) + 24
        })
      }
    }
    const observer = new ResizeObserver(measure)
    for (const text of lines.querySelectorAll(selector)) observer.observe(text)
    observer.observe(lines)
    measure()
    return () => observer.disconnect()
  }, [
    session,
    line?.text,
    line?.side,
    line?.time,
    line?.sub,
    line?.roman,
    frame.next?.text,
    frame.partner,
    frame.title,
    frame.artist,
    !!frame.countdown,
    p.deskSize,
    p.deskAlign,
    mode,
    p.deskTitle,
    p.translation,
    two
  ])
  const extra = mode === 'single' ? 0 : mode === 'next' ? 0.84 : 0.72
  return (
    <div
      ref={surface}
      className={[
        'desk-view',
        p.deskBackground,
        mode,
        two && 'reserve-two',
        outgoing && 'blending',
        frame.playing && 'playing'
      ]
        .filter(Boolean)
        .join(' ')}
      data-align={p.deskAlign}
      style={
        {
          ...(p.desktopIndependent && {
            '--desk-ink':
              p.deskBackground === 'contrast'
                ? 'oklch(from ' + p.desktopText + ' max(.85, l) c h)'
                : p.desktopText,
            '--desk-accent':
              p.deskBackground === 'contrast'
                ? 'oklch(from ' + p.desktopAccent + ' max(.76, l) c h)'
                : p.desktopAccent
          }),
          '--desk-backing': (p.deskShade || 65) + '%',
          '--desk-opacity': p.opacity / 100,
          '--desk-size': p.deskSize + 'px',
          '--desk-rows': 1.5 + extra,
          '--desk-sub-size': mode === 'next' ? '.6em' : '.53em',
          textAlign: p.deskAlign
        } as CSSProperties
      }
    >
      <Lines frame={frame} p={prefs} />
      {outgoing && (
        <div className="desk-outgoing" aria-hidden="true">
          <Lines frame={outgoing} p={prefs} />
        </div>
      )}
    </div>
  )
}

// The original bilingual examples from LightMusic's messages_zh_CN / messages_en.
const zh = '越过山丘，沿着闪烁的河岸，看星光慢慢落在远方的窗前'
const english = 'Follow the river past the hills until the stars light up the windows'
const samples: Line[][] = [
  [
    { time: 0, text: zh, sub: english, words: [] },
    { time: 9, text: '天亮时，我们再出发', words: [] }
  ],
  [
    { time: 0, text: english, sub: zh, words: [] },
    { time: 9, text: 'At first light we set out again', words: [] }
  ]
]
export function DesktopLyricPreview({ p, en, image }: { p: Prefs; en: boolean; image?: string }) {
  const [scene, choose] = useState(2)
  const [seconds, update] = useState(3.3)
  const [paused, pause] = useState(false)
  const position = useRef(3.3)
  const target = useRef<HTMLDivElement>(null)
  const [line, next] = samples[Number(en)]
  const sampleLine = useMemo(
    () =>
      en
        ? line
        : {
            ...line,
            text: p.traditionalLyric ? '越過山丘，沿著閃爍的河岸，看星光慢慢落在遠方的窗前' : line.text,
            roman: p.romaji
              ? 'yuè guò shān qiū, yán zhe shǎn shuò de hé àn, kàn xīng guāng màn màn luò zài yuǎn fāng de chuāng qián'
              : undefined
          },
    [en, line, p.traditionalLyric, p.romaji]
  )
  const preview = useMemo(
    () => [sampleLine, p.traditionalLyric && !en ? { ...next, text: '天亮時，我們再出發' } : next],
    [sampleLine, next, en, p.traditionalLyric]
  )
  useEffect(() => {
    if (p.reduce || paused) return
    let timer = 0,
      visible = false,
      elapsed = position.current,
      start = 0
    const run = () => {
      if (visible && !document.hidden && !timer) {
        start = performance.now()
        timer = window.setInterval(() => {
          position.current = (elapsed + (performance.now() - start) / 1000) % 10
          update(position.current)
        }, 33)
      } else if ((!visible || document.hidden) && timer) {
        elapsed = (elapsed + (performance.now() - start) / 1000) % 10
        clearInterval(timer)
        timer = 0
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      run()
    })
    observer.observe(target.current!)
    document.addEventListener('visibilitychange', run)
    return () => {
      observer.disconnect()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', run)
    }
  }, [p.reduce, paused])
  return (
    <div className="desk-preview">
      <div className="row">
        <strong>{en ? 'Desktop lyrics' : '桌面歌词'}</strong>
        {!p.reduce && (
          <button
            className="btn preview-toggle"
            type="button"
            data-tip={paused ? (en ? 'Play preview' : '播放预览') : en ? 'Pause preview' : '暂停预览'}
            aria-label={paused ? (en ? 'Play preview' : '播放预览') : en ? 'Pause preview' : '暂停预览'}
            onClick={() => pause(!paused)}
          >
            <PlaybackToggleIcon playing={!paused} />
          </button>
        )}
        <div className="grow" />
        <Segments
          label={en ? 'Preview background' : '预览背景'}
          items={en ? ['Light', 'Dark', 'Image'] : ['浅色', '深色', '图片']}
          value={scene}
          change={choose}
        />
      </div>
      <div className={'desk-sample sample-' + scene} ref={target}>
        {scene === 2 && image && <img alt="" src={'light://theme/' + image} />}
        <DesktopLyricView
          p={p}
          line={sampleLine}
          all={preview}
          bilingual={!!(sampleLine.roman || (p.translation && sampleLine.sub))}
          next={preview[1]}
          time={p.reduce ? 4.5 : seconds}
          playing={!p.reduce && !paused}
          title={en ? 'LightMusic · Preview' : 'LightMusic · 预览'}
          end={9}
          session={-1}
        />
      </div>
    </div>
  )
}

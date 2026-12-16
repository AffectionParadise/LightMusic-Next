import {
  createContext,
  memo,
  useContext,
  useState,
  useEffect,
  useRef,
  useLayoutEffect,
  useMemo,
  type CSSProperties,
  type PointerEvent
} from 'react'
import { CornerDownLeft, Copy } from 'lucide-react'
import {
  currentLine,
  withInterludes,
  lineEnd,
  lyricWords,
  wordProgress,
  type Line
} from '../../core/lyrics'
import { active, duration, type State } from '../../shared/model'
import { lyricSources } from '../../shared/sources'
import { api, media } from './audio'
import { wordMotion, rowSpring } from '../../core/motion'
import { Choice, PopupMenu } from './Popups'
import type { Shared } from './App'

// Only the current line subscribes to the playback clock. Sample the actual
// media element between 40 ms ticks without advancing paused or preview frames.
const LyricClock = createContext({ time: 0, playing: false, offset: 0 })

function useLyricTime(desktopTime?: number) {
  const { time, playing, offset } = useContext(LyricClock)
  const [frame, setFrame] = useState(0)
  useLayoutEffect(() => {
    if (!playing) return
    let id = 0
    function sample() {
      if (!media.paused && !media.seeking) setFrame(media.currentTime + offset)
      id = requestAnimationFrame(sample)
    }
    sample()
    return () => cancelAnimationFrame(id)
  }, [playing, offset])
  if (desktopTime !== undefined) return desktopTime
  return playing && frame > time && frame - time <= 0.055 * media.playbackRate ? frame : time
}

type TextLineProps = { line: Line; reduce: boolean } & (
  | { desktopTime: number; end?: never; fontSize?: never }
  | { end: number; desktopTime?: never; fontSize: number }
)

export function TextLine({ line, desktopTime, end, reduce, fontSize }: TextLineProps) {
  const clock = useLyricTime(desktopTime)
  const desktop = desktopTime !== undefined
  const text = useRef<HTMLSpanElement>(null)
  const [font, setFont] = useState('')
  const timed = line.words.length > 0
  useLayoutEffect(() => {
    if (!desktop && !timed && text.current) setFont(getComputedStyle(text.current).font)
  }, [fontSize, desktop, timed, end])
  const words = useMemo(() => {
    if (end === undefined || timed) return line.words
    const context = document.createElement('canvas').getContext('2d')
    if (!context || !font) return lyricWords(line, end)
    context.font = font
    return lyricWords(line, end, (value) => context.measureText(value).width)
  }, [line, end, timed, font])
  const groups = useMemo(() => {
    const result: number[][] = []
    for (const [i, word] of words.entries()) {
      // Per-letter motion must not introduce a line break inside an English word.
      const latin = /^[\p{Script=Latin}\p{M}\p{N}'’]+$/u
      if (!timed && i && latin.test(word.text) && latin.test(words[i - 1].text)) result.at(-1)!.push(i)
      else result.push([i])
    }
    return result
  }, [words, timed])
  if (!words.length) return <>{line.text}</>
  const entrance = Math.min(1, Math.max(0, (clock - line.time) / 0.07))
  const motion = words.map((w) =>
    reduce
      ? { offset: 0, glow: 0 }
      : wordMotion(
          (clock - w.startTime) * 1000,
          (w.endTime - w.startTime) * 1000,
          timed,
          desktop ? 'desktop' : 'list'
        )
  )
  for (let i = words.length - 1; i >= 0; i--) {
    const w = words[i]
    if (w.startTime === w.endTime)
      motion[i].offset =
        (w.startTime === words[i + 1]?.startTime ? motion[i + 1] : motion[i - 1])?.offset ?? 0
  }
  function renderWord(i: number) {
    const w = words[i]
    if (!desktop && !w.text.trim()) return w.text
    const { offset, glow } = motion[i]
    return (
      <span
        key={i}
        className="word"
        style={
          {
            '--progress': wordProgress(words, i, clock) * 100 + '%',
            translate: offset ? '0 ' + offset * entrance + 'em' : undefined,
            '--glow': !desktop && glow ? glow : undefined,
            scale: !desktop && glow ? 1 + glow * glow * Math.min(0.065, 0.14 / w.text.length) : undefined,
            filter: desktop && glow ? 'drop-shadow(0 0 ' + glow * 0.18 + 'em var(--lyric))' : undefined
          } as CSSProperties
        }
      >
        {w.text}
      </span>
    )
  }
  return (
    <span ref={text}>
      {groups.map((g) =>
        g.length === 1 ? (
          renderWord(g[0])
        ) : (
          <span className="lyric-token" key={g[0]}>
            {g.map(renderWord)}
          </span>
        )
      )}
    </span>
  )
}

function WaitingDots({
  start,
  end,
  reduce,
  en
}: {
  start: number
  end: number
  reduce: boolean
  en: boolean
}) {
  const time = useLyricTime()
  const elapsed = Math.max(0, time - start),
    remaining = Math.max(0, end - time)
  const fill = 3 * Math.min(1, elapsed / Math.max(0.1, end - start - 0.38))
  const fade = reduce ? 1 : Math.min(1, remaining / 0.38)
  return (
    <span
      className="lyric-count"
      role="img"
      aria-label={en ? 'Instrumental' : '等待演唱'}
      style={{ opacity: fade, scale: 0.72 + 0.28 * fade }}
    >
      {[0, 1, 2].map((i) => {
        const beat = Math.min(1, Math.max(0, fill - i))
        const pulse = reduce ? 0 : 0.5 - 0.5 * Math.cos(elapsed * 3.4 - i * 0.78)
        return (
          <span key={i} style={{ '--beat': beat, '--pulse': pulse } as CSSProperties}>
            ·
          </span>
        )
      })}
    </span>
  )
}

function seek(s: State, line: Line) {
  if (line.time >= 0)
    void api.send({ type: 'seek', time: Math.max(0, line.time - s.prefs.offset), session: s.session })
}

function copyLine(line: Line, translation: boolean) {
  return navigator.clipboard.writeText(
    [line.text, line.roman, translation && line.sub].filter(Boolean).join('\n')
  )
}

const LyricRows = memo(function LyricRows({
  s,
  index,
  total,
  en,
  setReading
}: {
  s: State
  index: number
  total: number
  en: boolean
  setReading: (reading: boolean) => void
}) {
  function locate(l: Line) {
    if (l.time < 0) return
    seek(s, l)
    setReading(false)
  }
  const p = s.prefs
  return s.lines.map((l, i) => (
    <div
      key={i}
      role="button"
      tabIndex={0}
      data-index={i}
      data-wait={(l.text === '···' && !l.words.length && l.time >= 0) || undefined}
      aria-current={i === index || undefined}
      className={i === index ? 'line now' : 'line'}
      data-distance={index >= 0 ? Math.min(4, Math.abs(i - index)) : undefined}
      aria-description={en ? 'Right-click for lyric options' : '右键打开歌词菜单'}
      onDoubleClick={() => locate(l)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) locate(l)
      }}
    >
      {l.time >= 0 && (
        <button
          className="stamp"
          onClick={(e) => {
            if (e.detail < 2) locate(l)
          }}
        >
          {duration(Math.max(0, l.time - p.offset))}
        </button>
      )}
      <div className="line-body">
        <div dir="auto">
          {index === i && l.text === '···' && !l.words.length ? (
            <WaitingDots
              start={l.time}
              end={lineEnd(s.lines, i, total, p.offset)}
              reduce={p.reduce}
              en={en}
            />
          ) : index === i && p.wordByWord && (l.words.length || p.simulateLyrics) ? (
            <TextLine
              line={l}
              fontSize={p.fontSize}
              end={lineEnd(s.lines, i, total, p.offset)}
              reduce={p.reduce}
            />
          ) : (
            l.text
          )}
        </div>
        {l.roman && <p dir="auto">{l.roman}</p>}
        {l.sub && p.translation && <p dir="auto">{l.sub}</p>}
      </div>
    </div>
  ))
})

type Target = { index: number; x: number; y: number; session: number }
type Drag = { id: number; y: number; active: boolean }

export function Lyrics({
  s: state,
  time,
  en,
  total,
  open,
  send,
  set,
  preview
}: Shared & { time: number; total: number; preview: boolean }) {
  const lines = useMemo(() => withInterludes(state.lines), [state.lines])
  const s = useMemo(() => ({ ...state, lines }), [state, lines])
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const suppressClick = useRef(false)
  const [menu, showMenu] = useState<Target | null>(null)
  const [reading, setReading] = useState(false)
  const [activity, touched] = useState(0)
  const now = time + s.prefs.offset,
    index = currentLine(s.lines, now),
    synced = s.lines[0]?.time >= 0
  const track = active(s)
  const selected = menu?.session === s.session ? s.lines[menu.index] : undefined
  const cn = (zh: string, english: string) => (en ? english : zh)
  function read() {
    if (!synced) return
    setReading(true)
    touched((n) => n + 1)
  }
  function reset() {
    drag.current = null
    setReading(false)
    showMenu(null)
  }
  useEffect(() => {
    if (!reading || menu || drag.current?.active || !s.prefs.follow) return
    const id = window.setTimeout(() => setReading(false), s.prefs.follow * 1000)
    return () => clearTimeout(id)
  }, [reading, menu, activity, s.prefs.follow])
  useLayoutEffect(() => {
    reset()
    media.addEventListener('seeking', reset)
    return () => media.removeEventListener('seeking', reset)
  }, [s.session, preview])
  function release(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== e.pointerId) return
    const moved = drag.current.active
    drag.current = null
    if (moved) read()
  }
  function offsetBy(step: number) {
    const offset = step ? Math.round((s.prefs.offset + step) * 1000) / 1000 : 0
    set({ offset: Math.max(-60, Math.min(60, offset)) })
  }
  const lastSession = useRef<number>(undefined)
  const springs = useRef(new Set<Animation>())
  useLayoutEffect(() => {
    const el = ref.current
    const running = springs.current
    function stop() {
      for (const a of running) a.cancel()
      running.clear()
    }
    const changed = lastSession.current !== s.session
    lastSession.current = s.session
    if (!el || reading || menu || !synced) {
      stop()
      if (el && changed) el.scrollTop = 0
      return
    }
    const target = Math.max(0, index)
    const row = el.children[target] as HTMLElement
    const center = () => {
      el.scrollTop = row.offsetTop - el.clientHeight * 0.46 + row.offsetHeight / 2
    }
    const previous = el.scrollTop
    center()
    const delta = el.scrollTop - previous
    if (changed || s.prefs.reduce || Math.abs(delta) > el.clientHeight) {
      stop()
    } else if (Math.abs(delta) >= 1) {
      const keys = rowSpring.map((f) => ({ translate: '0 ' + delta * f + 'px' }))
      for (let i = Math.max(0, target - 10); i <= Math.min(el.children.length - 1, target + 10); i++) {
        const rank = (i - target) * Math.sign(delta) + 1
        // Overlapping phrases inherit the previous spring's remaining displacement.
        const animation = el.children[i].animate(keys, {
          duration: 820,
          delay: Math.min(170, Math.max(0, rank) * 42),
          composite: 'add',
          fill: 'backwards'
        })
        running.add(animation)
        animation.onfinish = () => running.delete(animation)
      }
    }
    const resize = new ResizeObserver(center)
    resize.observe(el)
    resize.observe(row)
    return () => resize.disconnect()
  }, [
    index,
    reading,
    menu,
    synced,
    s.prefs.reduce,
    s.prefs.fontSize,
    s.prefs.translation,
    s.lines.length,
    s.session
  ])
  if (!s.lines.length)
    return (
      <div className="no-lyrics">
        <span>{en ? 'No lyrics available' : '暂无歌词'}</span>
        {track && (
          <button className="pill" onClick={() => send({ type: 'openLyrics' })}>
            {cn('打开歌词文件', 'Open lyrics file')}
          </button>
        )}
      </div>
    )
  return (
    <section className="words">
      <div
        tabIndex={0}
        ref={ref}
        className={
          'lyric-scroll' +
          (reading ? ' reading' : '') +
          (synced ? '' : ' untimed') +
          (s.playing && !preview ? ' playing' : '')
        }
        style={{ textAlign: s.prefs.lyricAlign, '--align': s.prefs.lyricAlign } as CSSProperties}
        onWheel={(e) => {
          if (!e.currentTarget.contains(document.activeElement))
            e.currentTarget.focus({ preventScroll: true })
          read()
        }}
        onFocus={(e) => {
          if (e.target !== e.currentTarget && e.target.matches(':focus-visible')) read()
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          const row = (e.target as HTMLElement).closest<HTMLElement>('.line')
          if (!row || drag.current?.active) return
          row.focus({ preventScroll: true })
          const rect = row.getBoundingClientRect()
          showMenu({
            session: s.session,
            index: Number(row.dataset.index),
            x: e.clientX || rect.left + 25,
            y: e.clientY || rect.top + 25
          })
        }}
        onDragStart={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          suppressClick.current = false
          drag.current = { id: e.pointerId, y: e.clientY, active: false }
          const target = (e.target as HTMLElement).closest('button,.line') ?? e.currentTarget
          target.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d || e.pointerId !== d.id) return
          const distance = d.y - e.clientY
          if (!d.active) {
            if (Math.abs(distance) < 3) return
            d.active = true
            suppressClick.current = true
            read()
          }
          d.y = e.clientY
          e.currentTarget.scrollTop += distance
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onClickCapture={(e) => {
          if (suppressClick.current && e.detail > 0) {
            e.preventDefault()
            e.stopPropagation()
          }
        }}
        onDoubleClickCapture={(e) => {
          if (suppressClick.current || (e.target as HTMLElement).closest('.stamp')) e.stopPropagation()
        }}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
            const row = (e.target as HTMLElement).closest<HTMLElement>('.line')
            const l = s.lines[row ? Number(row.dataset.index) : index]
            if (l) {
              e.preventDefault()
              void copyLine(l, s.prefs.translation)
            }
            return
          }
          if (e.ctrlKey || e.altKey || e.metaKey) return
          if (e.key === 'Home') {
            e.preventDefault()
            reset()
            if (!synced) e.currentTarget.scrollTop = 0
          } else if (e.key === 'PageUp' || e.key === 'PageDown') {
            e.preventDefault()
            read()
            e.currentTarget.scrollTop += e.currentTarget.clientHeight * (e.key === 'PageUp' ? -0.8 : 0.8)
          } else if (['ArrowDown', 'ArrowUp', 'End'].includes(e.key)) read()
        }}
      >
        <LyricClock.Provider
          value={{ time: now, playing: s.playing && !preview && !s.prefs.reduce, offset: s.prefs.offset }}
        >
          <LyricRows s={s} index={index} total={total} en={en} setReading={setReading} />
        </LyricClock.Provider>
      </div>
      {!synced && (
        <small className="lyric-unsynced">
          {cn('歌词暂无时间轴，可手动滚动', 'Unsynced lyrics · scroll to read')}
        </small>
      )}
      {reading && synced && (
        <button className="pill follow" onClick={reset}>
          <CornerDownLeft size={16} />
          {cn('回到当前行', 'Follow')}
        </button>
      )}
      {menu && selected && (
        <PopupMenu
          cls="lyric-menu"
          anchor={menu}
          label={cn('歌词菜单', 'Lyric menu')}
          close={() => showMenu(null)}
        >
          {synced && (
            <Choice
              icon="findTrack"
              click={() => {
                seek(s, selected)
                reset()
              }}
            >
              {cn('定位到此句', 'Seek to line')} · {duration(Math.max(0, selected.time - s.prefs.offset))}
            </Choice>
          )}
          <button role="menuitem" onClick={() => void copyLine(selected, s.prefs.translation)}>
            <Copy />
            <span>{cn('复制歌词', 'Copy lyrics')}</span>
            <small>Ctrl+C</small>
          </button>
          <Choice icon="file" click={() => send({ type: 'openLyrics' })}>
            {cn('打开歌词文件', 'Open lyrics file')}
          </Choice>
          <Choice icon="file" click={() => open('lyricFile')}>
            {cn('查看歌词文件', 'View lyrics file')}
          </Choice>
          {track?.source && lyricSources.includes(track.source) && (
            <Choice icon="download" click={() => send({ type: 'downloadLyric', id: track.id })}>
              {cn('下载歌词', 'Download lyrics')}
            </Choice>
          )}
          <hr />
          <Choice
            icon="track"
            toggle
            active={s.prefs.wordByWord}
            click={() => set({ wordByWord: !s.prefs.wordByWord })}
          >
            {cn('逐字高亮', 'Word-by-word highlighting')}
          </Choice>
          {synced && (
            <>
              <div className="offset-label">
                {cn('歌词偏移', 'Lyric offset')}　{s.prefs.offset > 0 ? '+' : ''}
                {s.prefs.offset} s
              </div>
              <div className="offset-steps">
                {[0.5, 0.1, 0, -0.1, -0.5].map((step) => (
                  <button role="menuitem" key={step} data-keep onClick={() => offsetBy(step)}>
                    {step === 0 ? cn('重置', 'Reset') : (step > 0 ? '+' : '') + step}
                  </button>
                ))}
              </div>
            </>
          )}
        </PopupMenu>
      )}
    </section>
  )
}

import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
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
import { GraphicLyrics } from './GraphicLyrics'
import { CornerDownLeft } from 'lucide-react'
import { withInterludes, lineEnd, lyricWords, type Line } from '../../../../core/lyrics'
import { paintWords, paintedProgress, type PaintedWord } from '../../../../core/lyricLayout'
import { flowCurve, flowDelay, flowDuration, noteMotion, noteRun } from '../../../../core/lyricify'
import './lyricify.css'
import { active, timestamp, type State } from '../../../../shared/model'
import { lyricSources } from '../../../../shared/sources'
import { api, media } from '../../audio/audio'
import {
  wordMotion,
  wordFocus,
  rowSpring,
  handoffSpring,
  rowDuration,
  rowDelay,
  sungLift,
  sustainedGlyph,
  sustainedSweep
} from '../../../../core/motion'
import { rubyText } from './RubyText'
import { Choice, PopupMenu } from '../../ui/Popups'
import { useVocalFrame, useMotion } from './useVocalFrame'
import type { VocalFrame } from '../../../../core/vocals'
import { useLyricFont } from './useLyricFont'
import type { Shared } from '../../App'

// One media sample per frame, shared by leads, backing vocals and the cue.
const LyricClock = createContext(0)
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

function usePlaybackClock(time: number, playing: boolean, session: number) {
  const [frame, setFrame] = useState(0)
  useLayoutEffect(() => {
    if (!playing) return
    let id = 0
    function sample() {
      if (!media.paused && !media.seeking && !document.hidden) setFrame(media.currentTime)
      id = requestAnimationFrame(sample)
    }
    const reset = () => setFrame(0)
    media.addEventListener('seeking', reset)
    document.addEventListener('visibilitychange', reset)
    sample()
    return () => {
      cancelAnimationFrame(id)
      media.removeEventListener('seeking', reset)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [playing, session])
  return playing &&
    !media.paused &&
    !media.seeking &&
    frame > time &&
    frame - time <= 0.055 * media.playbackRate
    ? frame
    : time
}

type TextLineProps = { line: Line; reduce: boolean; typeface?: string; lyricify?: boolean } & (
  | { desktopTime: number; end?: never; fontSize?: never }
  | { end: number; desktopTime?: never; fontSize: number }
)

export function TextLine({
  line,
  desktopTime,
  end,
  reduce,
  fontSize,
  typeface,
  lyricify = false
}: TextLineProps) {
  const now = useContext(LyricClock)
  const clock = desktopTime ?? now
  const desktop = desktopTime !== undefined
  const text = useRef<HTMLSpanElement>(null)
  const [font, setFont] = useState('')
  const [width, setWidth] = useState(Infinity)
  const timed = line.words.length > 0
  useLayoutEffect(() => {
    const span = text.current
    const box = span?.parentElement
    if (!box || !span) return
    const measure = () => {
      setFont(getComputedStyle(span).font)
      if (!desktop && box.clientWidth > 0) setWidth(box.clientWidth)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => observer.disconnect()
  }, [fontSize, desktop, timed, end, typeface])
  const words = useMemo<PaintedWord[]>(() => {
    const context = document.createElement('canvas').getContext('2d')
    if (!context || !font) return timed || end === undefined ? line.words : lyricWords(line, end)
    context.font = font
    const measure = (value: string) => context.measureText(value).width
    const parts = timed || end === undefined ? line.words : lyricWords(line, end, measure)
    return paintWords(parts, width, measure, lyricify && timed)
  }, [line, end, timed, font, typeface, width, lyricify])
  const glyphs = useMemo(() => {
    if (desktop || !timed || !font) return []
    const ctx = document.createElement('canvas').getContext('2d')
    if (!ctx) return []
    ctx.font = font
    return words.map((w) => {
      // Leave cursive runs, wrapped fragments and whitespace intact.
      if (
        (!lyricify && w.segments) ||
        w.fragment ||
        w.endTime - w.startTime < (lyricify ? 0.55 : 1) ||
        w.text.length < 2 ||
        w.text.length > 48 ||
        !/^[\p{Script=Latin}\p{M}\p{N}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{P}]+\s*$/u.test(
          lyricify ? w.text.trimStart() : w.text
        )
      )
        return
      const parts = Array.from(graphemes.segment(w.text.trim()), (g) => g.segment)
      if (parts.length < 2 || parts.length > 20) return
      const widths = parts.map((c) => ctx.measureText(c).width)
      const total = widths.reduce((a, b) => a + b, 0)
      if (!total || widths.some((n) => n <= 0)) return
      let left = 0
      return parts.map((text, i) => {
        const from = left / total
        left += widths[i]
        return { text, from, share: widths[i] / total }
      })
    })
  }, [words, desktop, font, timed, lyricify])
  const groups = useMemo(() => {
    const result: number[][] = []
    for (const [i, word] of words.entries()) {
      // Per-letter motion must not introduce a line break inside an English word.
      const latin = /^[\p{Script=Latin}\p{M}\p{N}'’]+$/u
      if (
        i &&
        !word.fragment &&
        !words[i - 1].fragment &&
        latin.test(word.text) &&
        latin.test(words[i - 1].text)
      )
        result.at(-1)!.push(i)
      else result.push([i])
    }
    return result
  }, [words])
  const offsets = useMemo(() => {
    if (!line.furigana) return
    let cursor = 0
    return words.map((w) => {
      const start = line.text.indexOf(w.text, cursor)
      if (start >= 0) cursor = start + w.text.length
      return start
    })
  }, [line, words])
  if (!words.length) return <>{rubyText(line)}</>
  const entrance = Math.min(1, Math.max(0, (clock - line.time) / 0.07))
  const envelope = desktop ? entrance : Math.min(entrance, Math.max(0, (end - clock) / 0.14))
  const motion = words.map<{ offset: number; glow: number; scale?: number }>((w) => {
    if (reduce) return { offset: 0, glow: 0, scale: 1 }
    const duration = w.endTime - w.startTime
    // A single timed phrase may wrap. Keep the halo and lift with the
    // moving edge instead of lighting all visual rows at once.
    const from = w.fragment?.from ?? 0
    const to = w.fragment?.to ?? 1
    if (lyricify)
      return noteMotion(clock - w.startTime - duration * from, duration * (to - from), 0, 1, timed)
    return wordMotion(
      (clock - w.startTime - duration * from) * 1000,
      duration * (to - from) * 1000,
      timed,
      desktop ? 'desktop' : 'list'
    )
  })
  for (let i = words.length - 1; i >= 0; i--) {
    const w = words[i]
    if (w.startTime === w.endTime)
      motion[i].offset =
        (w.startTime === words[i + 1]?.startTime ? motion[i + 1] : motion[i - 1])?.offset ?? 0
  }
  function renderWord(i: number) {
    const w = words[i]
    if (!desktop && !w.text.trim()) return w.text
    const letters = glyphs[i]
    let index = offsets?.[i] ?? -1
    function content(value: string) {
      if (index < 0) return value
      const start = index
      index += value.length
      return rubyText(line, value, start)
    }
    const progress = paintedProgress(words, i, clock)
    const front = letters && !reduce && !lyricify ? sustainedSweep(progress) : progress
    const glow = motion[i].glow * (desktop ? 1 : envelope)
    const duration = w.endTime - w.startTime
    const lift =
      reduce || desktop || lyricify
        ? 0
        : sungLift(
            clock - w.startTime - duration * (w.fragment?.from ?? 0),
            duration * ((w.fragment?.to ?? 1) - (w.fragment?.from ?? 0)),
            timed
          )
    const { offset, blur } =
      desktop || reduce || lyricify || w.startTime === w.endTime
        ? { offset: motion[i].offset, blur: 0 }
        : wordFocus(motion[i], motion[i - 1], motion[i + 1])
    // Cap expansion of an unsplit phrase so it cannot cover adjacent words.
    const scale = motion[i].scale
    const stretch =
      scale === undefined
        ? glow * glow * Math.min(0.052, 0.115 / w.text.length)
        : (scale - 1) * envelope * Math.min(1, 3 / w.text.length)
    const run = lyricify && letters && !reduce ? noteRun(clock - w.startTime, duration, letters) : undefined
    return (
      <span
        key={i}
        className={letters ? 'word sustained' : 'word'}
        data-segments={w.segments?.ends.join(',')}
        data-fragment={w.fragment ? i : undefined}
        style={
          {
            '--progress': progress * 100 + '%',
            '--travel': !desktop ? front - 1 : undefined,
            translate:
              !letters && (offset || lift) ? '0 ' + Math.min(offset, lift) * envelope + 'em' : undefined,
            '--soft-edge':
              blur > 0.001
                ? 'blur(' + Math.min(1.3, blur * (fontSize || 0) * 1.2) * envelope + 'px)'
                : undefined,
            '--glow': !desktop && glow ? glow : undefined,
            scale: !desktop && !letters && glow ? 1 + stretch : undefined,
            filter: desktop && glow ? 'drop-shadow(0 0 ' + glow * 0.18 + 'em var(--lyric))' : undefined
          } as CSSProperties
        }
      >
        {letters ? (
          <>
            {lyricify && content(w.text.slice(0, w.text.length - w.text.trimStart().length))}
            {letters.map(({ text, from, share }, k) => {
              const { offset, scale, glow } =
                run?.[k] ?? sustainedGlyph(progress, k, letters.length, (clock - w.endTime) * 1000)
              const x = run ? run[k].x * envelope * 100 + '%' : '0'
              return (
                <span
                  className="lyric-glyph"
                  key={k}
                  style={
                    {
                      '--progress': ((front - from) / share) * 100 + '%',
                      '--glow': reduce ? 0 : glow * envelope,
                      transformOrigin: lyricify ? '50% 62%' : ((0.5 - from) / share) * 100 + '% 50%',
                      translate: reduce ? undefined : x + ' ' + offset * envelope + 'em',
                      scale: reduce ? undefined : 1 + (scale - 1) * envelope
                    } as CSSProperties
                  }
                >
                  {content(text)}
                </span>
              )
            })}
            {w.text.slice(w.text.trimEnd().length)}
          </>
        ) : (
          content(w.text)
        )}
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
  const time = useContext(LyricClock)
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

function voiceAt(row: HTMLElement, line: Line, target: EventTarget | null) {
  const child = target instanceof Element ? target.closest<HTMLElement>('[data-backing]') : null
  return child && row.contains(child) ? (line.backing?.[Number(child.dataset.backing)] ?? line) : line
}

// Keep the immediate neighbours laid out with the same timed spans. Their
// clocks stay still until they sing, without remounting the text on entry.
function StagedLine({ at, children }: { at?: number; children: React.ReactNode }) {
  const clock = useContext(LyricClock)
  return <LyricClock.Provider value={at ?? clock}>{children}</LyricClock.Provider>
}

const LyricRows = memo(function LyricRows({
  s,
  frame,
  total,
  en,
  setReading,
  reduce
}: {
  s: State
  frame: VocalFrame
  total: number
  en: boolean
  reduce: boolean
  setReading: (reading: boolean) => void
}) {
  const p = s.prefs
  const lyricify = p.style === 'lyricify' && s.lines[0]?.time >= 0
  const typeface = useLyricFont(p)
  function locate(l: Line) {
    if (l.time < 0) return
    seek(s, l)
    setReading(false)
  }
  function voice(l: Line, i: number, backing?: number) {
    const on = frame.active.has(l)
    const end = l.endTime ?? lineEnd(s.lines, i, total, p.offset)
    const bg = backing !== undefined
    const side = l.side ?? s.lines[i].side
    function secondary(type: 'sub' | 'roman') {
      const text = l[type]
      if (!text) return null
      const words = type === 'sub' ? l.subWords : l.romanWords
      return (
        <p dir="auto" data-track={type}>
          {on && p.wordByWord && words?.length ? (
            <TextLine
              line={{ text, words, time: words[0].startTime }}
              end={words.at(-1)!.endTime || end}
              fontSize={p.fontSize * (bg ? 0.77 : 1) * (lyricify ? 0.55 : 0.59)}
              lyricify={lyricify}
              typeface={typeface}
              reduce={reduce}
            />
          ) : (
            text
          )}
        </p>
      )
    }
    const staged = lyricify && !bg && Math.abs(i - frame.anchor) <= 1 && l.kind !== 'instrumental'
    const sung = (on || staged) && p.wordByWord && (l.words.length > 0 || p.simulateLyrics)
    const main = sung ? (
      <TextLine
        line={l}
        fontSize={p.fontSize * (bg ? 0.77 : 1)}
        typeface={typeface}
        end={end}
        reduce={reduce}
        lyricify={lyricify}
      />
    ) : rubyText(l)
    return (
      <div
        key={bg ? backing : 'lead'}
        className={'line-body' + (bg ? ' backing-lyric' : '') + (on ? ' singing' : '')}
        data-backing={backing}
        data-voice={bg ? 'backing' : 'lead'}
        data-agent={l.agent}
        data-side={side}
        data-active={on || undefined}
        role={l.time >= 0 ? 'button' : undefined}
        aria-label={bg ? (en ? 'Backing vocals · ' : '和声 · ') + l.text : undefined}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            e.stopPropagation()
            locate(l)
          }
        }}
        onDoubleClick={(e) => {
          e.stopPropagation()
          locate(l)
        }}
      >
        <div dir="auto">
          {on && l.kind === 'instrumental' ? (
            <WaitingDots start={l.time} end={end} reduce={reduce} en={en} />
          ) : staged ? (
            <StagedLine at={on ? undefined : i <= frame.anchor ? end : l.time}>{main}</StagedLine>
          ) : (
            main
          )}
        </div>
        {secondary('roman')}
        {p.translation && secondary('sub')}
      </div>
    )
  }
  const focus = frame.groups.size ? frame.groups : new Set(frame.anchor >= 0 ? [frame.anchor] : [])
  return s.lines.map((l, i) => {
    const active = frame.groups.has(i)
    let distance = 4
    for (let j = Math.max(0, i - 3); j <= i + 3; j++)
      if (focus.has(j)) distance = Math.min(distance, Math.abs(i - j))
    return (
      <div
        key={i}
        data-index={i}
        data-wait={l.kind === 'instrumental' || undefined}
        aria-current={i === frame.anchor || undefined}
        className={active ? 'line now' : 'line'}
        data-distance={frame.anchor >= 0 ? distance : undefined}
        aria-description={en ? 'Right-click for lyric options' : '右键打开歌词菜单'}
        onDoubleClick={() => locate(l)}
      >
        {l.time >= 0 && (
          <button
            className="stamp"
            type="button"
            aria-label={(en ? 'Seek to ' : '定位到 ') + timestamp(Math.max(0, l.time - p.offset))}
            onClick={(e) => {
              if (e.detail < 2) locate(l)
            }}
          >
            <Icon name="seekLine" size={11} />
            {timestamp(Math.max(0, l.time - p.offset))}
          </button>
        )}
        {voice(l, i)}
        {l.backing?.map((part, j) => voice(part, i, j))}
      </div>
    )
  })
})

type Target = { voice: Line; x: number; y: number; session: number }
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
  const springs = useRef(new Set<Animation>())
  const drag = useRef<Drag | null>(null)
  const suppressClick = useRef(false)
  const [menu, showMenu] = useState<Target | null>(null)
  const [reading, setReading] = useState(false)
  const [activity, touched] = useState(0)
  const reduce = useMotion(s.prefs).lyrics
  const playing = s.playing && !preview && !reduce
  const now = usePlaybackClock(time, playing, s.session) + s.prefs.offset
  const frame = useVocalFrame(s.lines, now)
  const synced = s.lines[0]?.time >= 0
  const lyricify = synced && s.prefs.style === 'lyricify'
  const next = s.lines[frame.anchor + 1]
  // Use a vocal gap to bring the next line into place. Never advance
  // the word clock, cut off a long note or steal focus from a duet.
  const cue = lyricify && !reduce && !frame.active.size && next && next.time - now <= 0.34
  const index = cue ? frame.anchor + 1 : frame.anchor
  const lastLead = frame.leads.at(-1) ?? index
  const track = active(s)
  const selected = menu?.session === s.session ? menu.voice : undefined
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
    const player = media
    const running = springs.current
    const cancel = () => {
      for (const a of running) a.cancel()
      running.clear()
    }
    let resume = 0
    const list = ref.current
    function afterSeek() {
      cancelAnimationFrame(resume)
      // Commit the new time once with no CSS interpolation from the old words.
      resume = requestAnimationFrame(() => {
        resume = requestAnimationFrame(() => {
          if (list) delete list.dataset.seeking
        })
      })
    }
    function restart() {
      cancelAnimationFrame(resume)
      if (list) list.dataset.seeking = 'true'
      cancel()
      reset()
    }
    function visibility() {
      cancel()
      if (!document.hidden) reset()
    }
    player.addEventListener('seeking', restart)
    player.addEventListener('seeked', afterSeek)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      cancel()
      player.removeEventListener('seeking', restart)
      player.removeEventListener('seeked', afterSeek)
      cancelAnimationFrame(resume)
      if (list) delete list.dataset.seeking
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [s.session, s.handoff, preview])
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
  const lastLayout = useRef(lyricify)
  const previousLeads = useRef<number[]>([])
  const typeface = useLyricFont(s.prefs)
  useLayoutEffect(() => {
    const el = ref.current
    const running = springs.current
    function stop() {
      for (const a of running) a.cancel()
      running.clear()
    }
    const changed = lastSession.current !== s.session || lastLayout.current !== lyricify
    lastLayout.current = lyricify
    const handoff = !changed && previousLeads.current.slice(1).includes(index)
    previousLeads.current = frame.leads
    lastSession.current = s.session
    if (!el || reading || menu || !synced) {
      stop()
      if (el && changed) el.scrollTop = 0
      return
    }
    const target = Math.max(0, index)
    const row = el.children[target] as HTMLElement
    if (!row) {
      stop()
      return
    }
    const last = (el.children[lastLead] as HTMLElement | undefined) ?? row
    const center = () => {
      if (lyricify) {
        // Keep the first line of text at the same height even on wrapped rows.
        const lead = row.querySelector<HTMLElement>('[data-voice="lead"]')
        el.scrollTop = row.offsetTop + (lead?.offsetTop ?? 0) - el.clientHeight * 0.12
        return
      }
      const height = last.offsetTop + last.offsetHeight - row.offsetTop
      // Hold the first lead through a duet. Only shift the group when the
      // new lead would fall into the fading lower margin.
      const overflow = height - row.offsetHeight / 2 - el.clientHeight * 0.31
      const correction = height <= el.clientHeight * 0.68 ? Math.max(0, overflow) : 0
      el.scrollTop = row.offsetTop + row.offsetHeight / 2 + correction - el.clientHeight * 0.46
    }
    const previous = el.scrollTop
    center()
    const delta = el.scrollTop - previous
    if (
      changed ||
      reduce ||
      preview ||
      media.seeking ||
      el.dataset.seeking ||
      Math.abs(delta) > el.clientHeight
    ) {
      stop()
    } else if (Math.abs(delta) >= 1) {
      const curve = lyricify ? flowCurve : handoff ? handoffSpring : rowSpring
      const keys = curve.map((f) => ({
        translate: '0 ' + delta * f + 'px'
      }))
      for (let i = Math.max(0, target - 10); i <= Math.min(el.children.length - 1, target + 10); i++) {
        const rank = (i - target) * Math.sign(delta) + 1
        // Overlapping phrases inherit the previous spring's remaining displacement.
        const animation = el.children[i].animate(keys, {
          duration: lyricify ? flowDuration : rowDuration,
          delay: handoff ? 0 : lyricify ? flowDelay(rank) : rowDelay(rank),
          composite: 'add',
          fill: 'backwards'
        })
        running.add(animation)
        animation.onfinish = () => running.delete(animation)
      }
    }
    const resize = new ResizeObserver(() => {
      const before = el.scrollTop
      center()
      if (Math.abs(el.scrollTop - before) >= 1) stop()
    })
    resize.observe(el)
    resize.observe(row)
    if (last !== row) resize.observe(last)
    let disposed = false
    void document.fonts.ready.then(() => {
      if (!disposed) center()
    })
    return () => {
      disposed = true
      resize.disconnect()
    }
  }, [
    index,
    lastLead,
    lyricify,
    reduce,
    preview,
    typeface,
    reading,
    menu,
    synced,
    s.prefs.fontSize,
    s.prefs.translation,
    s.lines.length,
    s.session
  ])
  if (s.lyricGraphic)
    return <GraphicLyrics key={s.lyricGraphic} revision={s.lyricGraphic} time={now} session={s.session} />
  if (!s.lines.length)
    return (
      <div className="no-lyrics">
        <span>
          {s.loadingLyrics && <BusyIcon />}
          {s.loadingLyrics ? cn('正在加载歌词…', 'Loading lyrics…') : cn('暂无歌词', 'No lyrics available')}
        </span>
        {track && (
          <button className="pill" onClick={() => send({ type: 'openLyrics' })}><Icon name="lyricOpen" size={15} cls="action-symbol" />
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
          (lyricify ? ' lyricify' : '') +
          (reduce ? ' low-motion' : '') +
          (reading ? ' reading' : '') +
          (synced ? '' : ' untimed') +
          (playing ? ' playing' : '')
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
          const voice = voiceAt(row, s.lines[Number(row.dataset.index)], e.target)
          ;(e.target as HTMLElement)
            .closest<HTMLElement>('.line-body, .stamp')
            ?.focus({ preventScroll: true })
          const rect = row.getBoundingClientRect()
          showMenu({
            voice,
            session: s.session,
            x: e.clientX || rect.left + 25,
            y: e.clientY || rect.top + 25
          })
        }}
        onDragStart={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          suppressClick.current = false
          drag.current = { id: e.pointerId, y: e.clientY, active: false }
          const target = (e.target as HTMLElement).closest('button,.line-body,.line') ?? e.currentTarget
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
            const l = row ? voiceAt(row, s.lines[Number(row.dataset.index)], e.target) : s.lines[frame.anchor]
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
        <LyricClock.Provider value={now}>
          <LyricRows s={s} frame={frame} total={total} en={en} setReading={setReading} reduce={reduce} />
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
              icon="seekLine"
              click={() => {
                seek(s, selected)
                reset()
              }}
            >
              {cn('定位到此句', 'Seek to line')} · {timestamp(Math.max(0, selected.time - s.prefs.offset))}
            </Choice>
          )}
          <Choice icon="lyricOpen" click={() => send({ type: 'openLyrics' })}>
            {cn('打开歌词文件', 'Open lyrics file')}
          </Choice>
          <Choice icon="lyricFile" click={() => open('lyricFile')}>
            {cn('查看歌词文件', 'View lyrics file')}
          </Choice>
          {track?.source && lyricSources.includes(track.source) && (
            <Choice icon="lyricDownload" click={() => send({ type: 'downloadLyric', id: track.id })}>
              {cn('下载歌词', 'Download lyrics')}
            </Choice>
          )}
          <hr />
          <Choice
            icon="wordHighlight"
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
                  <button
                    role="menuitem"
                    key={step}
                    data-keep
                    onClick={() => offsetBy(step)}
                    data-tip={step === 0 ? cn('重置', 'Reset') : undefined}
                    aria-label={step === 0 ? cn('重置', 'Reset') : undefined}
                  >
                    {step === 0 ? <Icon name="lyricReset" size={15} /> : (step > 0 ? '+' : '') + step}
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

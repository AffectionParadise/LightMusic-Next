import { regularDefaults } from '../../../../shared/regularAppearance'
import { regularStyle } from './regularAppearance'
import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import {
  createContext,
  memo,
  useContext,
  useState,
  useEffect,
  useEffectEvent,
  useRef,
  useLayoutEffect,
  useMemo,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent
} from 'react'
import { GraphicLyrics } from './GraphicLyrics'
import { Reveal } from '../../ui/Disclosure'
import { usePaneMotion } from '../../lib/useMotion'
import {
  duetDelay, lyricDepths, lyricScrollTarget, lyricTracks, trackWords, type LyricTrack, type ReadingLine
} from '../../../../core/lyricReading'
import { emptyLyricsMessage, TimingLabel, useReadingLines } from './LyricStatus'
import { positionLyrics, moveReadingFocus } from './lyricViewport'
import { CornerDownLeft } from 'lucide-react'
import { lineEnd, lyricWords, type Line } from '../../../../core/lyrics'
import { paintWords, paintedProgress, type PaintedWord } from '../../../../core/lyricLayout'
import { active, timestamp, type State } from '../../../../shared/model'
import { lyricSources } from '../../../../shared/sources'
import { api, media } from '../../audio/audio'
import {
  wordMotion,
  wordFocus,
  rowSpring,
  handoffSpring,
  rowDelay,
  wideRowCurve,
  wideRowDelay,
  wideGlyph,
  wideLift,
  duetLift,
  duetRowCurve,
  sungLift,
  sustainedGlyph,
  sustainedSweep
} from '../../../../core/motion'
import { rubyText } from './RubyText'
import { Choice, PopupMenu } from '../../ui/Popups'
import { useMotion } from './useVocalFrame'
import { missedEntrance, readerClock } from './readerClock'
import { vocalTimeline, type VocalFrame } from '../../../../core/vocals'
import { useLyricFont } from './useLyricFont'
import type { Shared } from '../../App'

// One media sample per frame, shared by leads, backing vocals and the cue.
const LyricClock = createContext<ReturnType<typeof usePlaybackClock>>({
  read: () => 0,
  subscribe: () => () => {}
})

function useWordTime() {
  const clock = useContext(LyricClock)
  return useSyncExternalStore(clock.subscribe, clock.read)
}

function ClockedGraphic({ revision, session }: { revision: number; session: number }) {
  const time = useWordTime()
  return <GraphicLyrics revision={revision} session={session} time={time} />
}

const Appearance = createContext(regularDefaults)
type VoiceMetrics = { font: string; tracking: string; width: number }
const ReaderMetrics = createContext<Map<string, VoiceMetrics> | null>(null)
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

// Samples describe the remaining distance. A linear() stop at each original
// time preserves the small overshoot as well as the travel between samples.
const displacement = (curve: number[]) => 'linear(' + curve.map(value => 1 - value).join(',') + ')'
const scrollEase = {
  duet: displacement(duetRowCurve), wide: displacement(wideRowCurve),
  handoff: displacement(handoffSpring), regular: displacement(rowSpring)
}

// Canvas text measurement is synchronous. Reuse the same backing store for
// simultaneous voices without retaining any lyrics or stale font settings.
let ruler: CanvasRenderingContext2D | null
function measureContext(font: string, spacing: string) {
  if (!font) return null
  ruler ??= document.createElement('canvas').getContext('2d')
  if (ruler) {
    ruler.font = font
    ruler.letterSpacing = spacing
  }
  return ruler
}

// The player and the current-song preview share a decoder sample and a
// React batch. A paused preview and the example clock never subscribe.
const readers = new Set<(time: number, rate: number) => void>()
let nextFrame = 0
let lastSample = -1
let sampleAt = 0
function readFrame(at: number) {
  const rate = media.playbackRate
  if (!media.paused && !media.seeking && !document.hidden && media.readyState >= 3) {
    const position = media.currentTime
    // Chromium can report one identical audio block for several paints.
    // Only bridge a short block. A stalled decoder must not run on a timer.
    if (position !== lastSample) {
      lastSample = position
      sampleAt = at
    }
    const sample = position + Math.min(0.014, (at - sampleAt) / 1000) * rate
    for (const read of readers) read(sample, rate)
  } else lastSample = -1
  if (readers.size) nextFrame = requestAnimationFrame(readFrame)
}

function usePlaybackClock(time: number, playing: boolean, session: number, offset: number) {
  const clock = useMemo(readerClock, [session, playing])
  const snapshot = useRef(time)
  useLayoutEffect(() => {
    snapshot.current = time
  }, [time])
  useLayoutEffect(() => {
    if (!playing) return
    const player = media
    const sample = (position: number, rate: number) => {
      clock.sample(snapshot.current, position, rate)
    }
    const reset = () => {
      lastSample = -1
      clock.reset()
    }
    if (!readers.size) nextFrame = requestAnimationFrame(readFrame)
    readers.add(sample)
    player.addEventListener('seeking', reset)
    player.addEventListener('pause', reset)
    document.addEventListener('visibilitychange', reset)
    return () => {
      readers.delete(sample)
      if (!readers.size) {
        cancelAnimationFrame(nextFrame)
        lastSample = -1
      }
      player.removeEventListener('seeking', reset)
      player.removeEventListener('pause', reset)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [playing, clock])
  return useMemo(() => ({
    subscribe: clock.subscribe,
    read: () => clock.read(time) + offset
  }), [clock, time, offset])
}

function settleFocus(list: HTMLDivElement) {
  for (const animation of list.getAnimations({ subtree: true })) {
    if (animation instanceof CSSTransition && animation.playState !== 'finished' &&
      ['filter', 'opacity', 'transform', 'color'].includes(animation.transitionProperty) &&
      animation.effect instanceof KeyframeEffect &&
      animation.effect.target?.matches('.line, .line-body, .line-body p')) animation.finish()
  }
}

type TextLineProps = { line: ReadingLine; reduce: boolean; typeface?: string } & (
  | { desktopTime: number; end?: never; fontSize?: never; voiceStyle?: never }
  | { end: number; desktopTime?: never; fontSize: number; voiceStyle: string }
)

export function TextLine({ line, desktopTime, end, reduce, fontSize, typeface, voiceStyle }: TextLineProps) {
  const now = useWordTime()
  const look = useContext(Appearance)
  const clock = desktopTime ?? now
  const desktop = desktopTime !== undefined
  const text = useRef<HTMLSpanElement>(null)
  // Seed a replacement voice with the last measurement for its
  // column, weight and size. In particular, a held word can mount its glyphs
  // directly instead of replacing the whole word on the next commit.
  const metrics = useContext(ReaderMetrics)
  const [{ font, tracking, width }, setMetrics] = useState<VoiceMetrics>(() =>
    (voiceStyle && metrics?.get(voiceStyle)) || { font: '', tracking: '0px', width: Infinity }
  )
  const timed = line.words.length > 0
  useLayoutEffect(() => {
    const span = text.current
    const box = span?.parentElement
    if (!box || !span) return
    const measure = () => {
      const css = getComputedStyle(span)
      const next = {
        font: css.font,
        tracking: css.letterSpacing === 'normal' ? '0px' : css.letterSpacing,
        width: desktop ? Infinity : box.clientWidth || Infinity
      }
      if (voiceStyle && Number.isFinite(next.width)) metrics?.set(voiceStyle, next)
      setMetrics(prev => prev.font === next.font && prev.tracking === next.tracking && prev.width === next.width
        ? prev : next)
    }
    // Cached roles can use their last measurement for this commit. The
    // initial ResizeObserver delivery corrects it after normal layout.
    if ((!voiceStyle || !metrics?.has(voiceStyle)) && !span.closest('[data-scrubbing]')) measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => observer.disconnect()
  }, [fontSize, desktop, timed, end, typeface, look.weight, look.tracking, metrics, voiceStyle])
  const words = useMemo<PaintedWord[]>(() => {
    const context = measureContext(font, tracking)
    if (!context) return timed || end === undefined ? line.words : lyricWords(line, end)
    const measure = (value: string) => context.measureText(value).width
    const parts = timed || end === undefined ? line.words : lyricWords(line, end, measure)
    return paintWords(parts, width, measure)
  }, [line, end, timed, font, typeface, tracking, width])
  // The list's lift and halo have both settled 350 ms after a word.
  const rests = useMemo(() => words.map((w, i) =>
    i > 0 && w.startTime - words[i - 1].endTime >= 0.35
  ), [words])
  const glyphs = useMemo(() => {
    if (desktop || !timed || !font) return []
    const ctx = measureContext(font, tracking)
    if (!ctx) return []
    return words.map((w) => {
      // Leave cursive runs, wrapped fragments and whitespace intact.
      if (
        w.segments ||
        w.fragment ||
        (w.endTime - w.startTime) * 1000 < look.sustain ||
        w.text.length < 2 ||
        w.text.length > 48 ||
        !/^[\p{Script=Latin}\p{M}\p{N}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{P}]+\s*$/u.test(
          w.text
        )
      )
        return
      const parts = Array.from(graphemes.segment(w.text.trimEnd()), (g) => g.segment)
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
  }, [words, desktop, font, tracking, timed, look.sustain])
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
  let frontIndex = -1
  let completed = -1
  const entrance = Math.min(1, Math.max(0, (clock - line.time) / 0.07))
  const envelope = desktop ? entrance : Math.min(entrance, Math.max(0, (end - clock) / 0.14))
  const motion = words.map((w, i) => {
    const progress = paintedProgress(words, i, clock)
    if (!desktop && frontIndex < 0 && w.text.trim()) {
      // Keep the last sung visual row in view during a rest. The next
      // word may be on a different screen of an oversized cue.
      if (progress >= 1) completed = i
      else frontIndex = clock < w.startTime && completed >= 0 ? completed : i
    }
    if (reduce) return { offset: 0, glow: 0, progress }
    const duration = w.endTime - w.startTime
    if (look.soft && timed && !desktop && !w.fragment && !w.segments && duration * 1000 >= look.sustain &&
      /^\p{Script=Han}\p{M}*\s*$/u.test(w.text)) {
      const glyph = wideGlyph(progress, 0, 1, (clock - w.endTime) * 1000)
      return { ...glyph, offset: line.singer ? duetLift(progress) : glyph.offset, progress }
    }
    // A single timed phrase may wrap. Keep the halo and lift with the
    // moving edge instead of lighting all visual rows at once.
    const from = w.fragment?.from ?? 0
    const to = w.fragment?.to ?? 1
    const effect = wordMotion(
      (clock - w.startTime - duration * from) * 1000,
      duration * (to - from) * 1000,
      timed,
      desktop ? 'desktop' : 'list'
    )
    return { ...effect, progress }
  })
  if (frontIndex < 0) frontIndex = completed
  useLayoutEffect(() => {
    // Only oversized cues need a new measurement when the sweep advances.
    const span = text.current
    if (desktop || !span?.closest('[data-overflow-cue]')) return
    span.dispatchEvent(new Event('lyricfront', { bubbles: true }))
  }, [desktop, frontIndex])
  if (!words.length) return <>{rubyText(line)}</>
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
    const effect = motion[i]
    const { progress } = effect
    const front = letters && !reduce && !look.soft ? sustainedSweep(progress) : progress
    const glow = motion[i].glow * (desktop ? 1 : envelope)
    const duration = w.endTime - w.startTime
    const lift =
      reduce || desktop
        ? 0
        : sungLift(
            clock - w.startTime - duration * (w.fragment?.from ?? 0),
            duration * ((w.fragment?.to ?? 1) - (w.fragment?.from ?? 0)),
            timed
          )
    const { offset, blur } =
      desktop || reduce || w.startTime === w.endTime
        ? { offset: motion[i].offset, blur: 0 }
        : wordFocus(
            effect,
            rests[i] ? undefined : motion[i - 1],
            rests[i + 1] ? undefined : motion[i + 1]
          )
    const gentle = look.soft && timed && !desktop
    const shift = (gentle ? 'scale' in effect ? effect.offset : Math.max(-wideLift, Math.min(offset, lift))
      : Math.min(offset, lift)) * look.lift / 100
    return (
      <WordPaint
        key={i}
        w={w}
        line={line}
        start={offsets?.[i] ?? -1}
        letters={letters}
        fragment={w.fragment ? i : undefined}
        current={i === frontIndex}
        progress={progress}
        front={front}
        tail={letters ? Math.max(0, Math.min(350, (clock - w.endTime) * 1000)) : 0}
        desktop={desktop}
        reduce={reduce}
        gentle={gentle}
        envelope={envelope}
        glow={glow}
        shift={shift}
        blur={blur}
        fontSize={fontSize}
        magnification={'scale' in effect && typeof effect.scale === 'number' ? effect.scale : undefined}
      />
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

// The cue clock can tick several times within one decoder block. Only
// reconcile a word when its sweep, neighbours or release actually changed.
const WordPaint = memo(function WordPaint({
  w, line, start, letters, fragment, current, progress, front, tail, desktop,
  reduce, gentle, envelope, glow, shift, blur, fontSize, magnification
}: {
  w: PaintedWord
  line: ReadingLine
  start: number
  letters?: { text: string; from: number; share: number }[]
  fragment?: number
  current: boolean
  progress: number
  front: number
  tail: number
  desktop: boolean
  reduce: boolean
  gentle: boolean
  envelope: number
  glow: number
  shift: number
  blur: number
  fontSize?: number
  magnification?: number
}) {
  const look = useContext(Appearance)
  let index = start
  function content(value: string) {
    if (index < 0) return value
    const start = index
    index += value.length
    return rubyText(line, value, start)
  }
  return (
    <span
      className={letters ? 'word sustained' : 'word'}
      data-segments={w.segments?.ends.join(',')}
      data-fragment={fragment}
      data-front={current || undefined}
      data-lit={!desktop && !letters && glow * look.halo > 0 || undefined}
      style={
        {
          '--progress': progress * 100 + '%',
          '--travel': !desktop ? front - 1 : undefined,
          translate: !letters && shift ? '0 ' + shift * envelope + 'em' : undefined,
          '--soft-edge':
            blur > 0.001
              ? 'blur(' + Math.min(1.3, blur * (fontSize || 0) * 1.2) * envelope + 'px)'
              : undefined,
          '--glow': !desktop && glow ? glow * look.halo / 100 : undefined,
          scale:
            !desktop && !letters && glow
              ? 1 + (magnification !== undefined
                ? (magnification - 1) * envelope : glow * glow * Math.min(0.052, 0.115 / w.text.length)) * look.magnify / 100
              : undefined,
          filter: desktop && glow ? 'drop-shadow(0 0 ' + glow * 0.18 + 'em var(--lyric))' : undefined
        } as CSSProperties
      }
    >
      {letters ? (
        <>
          {letters.map(({ text, from, share }, k) => {
            const { offset, scale, glow } = gentle
              ? wideGlyph(progress, from, share, tail)
              : sustainedGlyph(progress, k, letters.length, tail)
            return (
              <span
                className="lyric-glyph"
                key={k}
                data-lit={!reduce && glow * envelope * look.halo > 0 || undefined}
                style={
                  {
                    '--progress': ((front - from) / share) * 100 + '%',
                    '--glow': reduce ? 0 : glow * envelope * look.halo / 100,
                    transformOrigin: ((0.5 - from) / share) * 100 + '% 50%',
                    translate: reduce ? undefined : '0 ' + offset * envelope * look.lift / 100 + 'em',
                    scale: reduce ? undefined : 1 + (scale - 1) * envelope * look.magnify / 100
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
})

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
  const time = useWordTime()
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

function seek(s: Pick<State, 'session' | 'prefs'>, line: Line) {
  if (line.time >= 0)
    void api.send({ type: 'seek', time: Math.max(0, line.time - s.prefs.offset), session: s.session })
}

function copyLine(line: Line, translation: boolean) {
  return navigator.clipboard.writeText(
    [line.text, line.roman, translation && line.sub].filter(Boolean).join('\n')
  )
}

function voiceAt(row: HTMLElement, line: Line, target: EventTarget | null) {
  const plain = target instanceof Element ? target.closest<HTMLElement>('[data-unplaced]') : null
  if (plain && row.contains(plain)) return { time: -1, text: plain.textContent || '', words: [] }
  const child = target instanceof Element ? target.closest<HTMLElement>('[data-backing]') : null
  return child && row.contains(child) ? (line.backing?.[Number(child.dataset.backing)] ?? line) : line
}

const LyricRows = memo(function LyricRows({
  s,
  frame,
  total,
  en,
  studio,
  setReading,
  reduce
}: {
  s: State
  frame: VocalFrame
  studio: boolean
  total: number
  en: boolean
  reduce: boolean
  setReading: (reading: boolean) => void
}) {
  const typeface = useLyricFont(s.prefs)
  // Before the first timestamp, the reader is already parked on row zero.
  // Resolve its neighbours now so the first note doesn't start a filter
  // and opacity animation on every row in both readers.
  const timed = s.lines[0]?.time >= 0
  const focus = frame.groups.size ? frame.groups : new Set(timed ? [Math.max(0, frame.anchor)] : [])
  const depths = lyricDepths(s.lines, focus)
  // Most lines keep the same distance and have no active voices on a handoff.
  // Don't reformat every timestamp and rebuild every voice for each new lead.
  return s.lines.map((_, i) => (
    <LyricRow
      key={i}
      i={i}
      lines={s.lines}
      prefs={s.prefs}
      session={s.session}
      total={total}
      typeface={typeface}
      en={en}
      reduce={reduce}
      setReading={setReading}
      studio={studio}
      voices={frame.groups.has(i) ? frame.active : undefined}
      current={i === frame.anchor}
      answering={i + 1 === frame.anchor && frame.groups.has(frame.anchor)}
      distance={timed ? depths[i] : undefined}
    />
  ))
})

const LyricRow = memo(function LyricRow({
  i, lines, prefs: p, session, total, typeface, en, studio, reduce, setReading, voices, current, answering, distance
}: Pick<State, 'lines' | 'prefs' | 'session'> & {
  i: number
  total: number
  typeface: string
  en: boolean
  reduce: boolean
  setReading: (reading: boolean) => void
  studio: boolean
  voices?: VocalFrame['active']
  current: boolean
  answering: boolean
  distance?: number
}) {
  const l: ReadingLine = lines[i]
  const secondary = p.style === 'normal' ? p.regularLook.secondary / 100 : 0.59
  function locate(l: Line) {
    if (l.time < 0) return
    seek({ session, prefs: p }, l)
    setReading(false)
  }
  function voice(l: ReadingLine, i: number, backing?: number) {
    const on = voices?.has(l)
    const end = l.endTime ?? lineEnd(lines, i, total, p.offset)
    const bg = backing !== undefined
    const side = l.side ?? lines[i].side
    const tracks = lyricTracks(l, p)
    const label = bg ? (en ? 'Backing vocals' : '和声')
      : l.singer === 'male' ? (en ? 'Male vocal' : '男声')
        : l.singer === 'female' ? (en ? 'Female vocal' : '女声')
          : l.singer === 'both' ? (en ? 'Together' : '合唱') : undefined
    function content(track: LyricTrack, primary: boolean) {
      if (on && l.kind === 'instrumental')
        return <WaitingDots start={l.time} end={end} reduce={reduce} en={en} />
      const words = trackWords(l, track)
      const original = track === 'text'
      if (!on || !p.wordByWord || (!words?.length && !(original && p.simulateLyrics)))
        return original ? rubyText(l) : l[track]
      const part = original ? l : { text: l[track]!, words: words!, time: words![0].startTime }
      return (
        <TextLine
          line={part}
          end={original ? end : part.words.at(-1)!.endTime}
          fontSize={p.fontSize * (bg ? 0.77 : 1) * (primary ? 1 : secondary)}
          voiceStyle={`${bg}-${primary}-${side ?? 'full'}`}
          typeface={typeface}
          reduce={reduce}
        />
      )
    }
    const hint = en
      ? 'Double-click or press Enter to jump. Tap on a touchscreen.'
      : '双击或按回车定位，触屏轻点定位'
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
        aria-label={label ? [label, ...tracks.map(k => l[k])].join(' · ') : undefined}
        data-tip={!studio && l.time >= 0 && !l.kind ? hint : undefined}
        aria-description={l.time >= 0 && !l.kind ? hint : undefined}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            e.stopPropagation()
            if (l.time >= 0)
              e.currentTarget.closest<HTMLElement>('.lyric-scroll')?.focus({ preventScroll: true })
            locate(l)
          }
        }}
        onClick={(e) => {
          // A physical mouse keeps single-click focus for Ctrl+C. Assistive
          // activation and touchscreen taps need no second click.
          if (e.detail === 0 || (e.nativeEvent as globalThis.PointerEvent).pointerType === 'touch') locate(l)
        }}
        onDoubleClick={(e) => {
          e.stopPropagation()
          locate(l)
        }}
      >
        <div dir="auto" data-track={tracks[0]}>{content(tracks[0], true)}</div>
        {tracks.slice(1).map((track) => (
          <p key={track} dir="auto" data-track={track}>{content(track, false)}</p>
        ))}
      </div>
    )
  }
  const unplaced = (rows?: string[]) =>
    rows?.map((text, i) => (
      <div
        key={i}
        className="line-body"
        data-unplaced=""
        tabIndex={-1}
        dir="auto"
        onDoubleClick={(e) => e.stopPropagation()}
      >
        {text}
      </div>
    ))
  const paired = l.endTime !== undefined && lines[i + 1]?.time < l.endTime
  return (
    <div
      data-index={i}
      data-singer={l.singer}
      data-answering={l.singer && answering || undefined}
      data-wait={l.kind === 'instrumental' || undefined}
      aria-current={current || undefined}
      className={voices ? 'line now' : 'line'}
      data-distance={distance}
      data-paired={paired || undefined}
      aria-description={en ? 'Right-click for lyric options' : '右键打开歌词菜单'}
      onDoubleClick={() => locate(l)}
    >
      {/* The inert studio never exposes timestamp controls. */}
      {!studio && l.time >= 0 && (
        <button
          className="stamp"
          tabIndex={-1}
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
      {unplaced(l.before)}
      {voice(l, i)}
      {l.backing?.map((part, j) => voice(part, i, j))}
      {unplaced(l.after)}
    </div>
  )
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
  preview,
  initialGap,
  studio = false
}: Shared & { time: number; total: number; preview: boolean; studio?: boolean; initialGap?: number }) {
  const lines = useReadingLines(state)
  const s = useMemo(() => ({ ...state, lines }), [state, lines])
  const regular = s.prefs.style === 'normal'
  const look = regular ? s.prefs.regularLook : regularDefaults
  const style = useMemo(() => regular ? regularStyle(look, s.prefs.fontSize) : undefined,
    [regular, look, s.prefs.fontSize])
  const ref = useRef<HTMLDivElement>(null)
  const springs = useRef(new Set<Animation>())
  const pendingFocus = useRef(false)
  const drag = useRef<Drag | null>(null)
  const suppressClick = useRef(false)
  const touch = useRef(false)
  const [menu, showMenu] = useState<Target | null>(null)
  const [reading, setReading] = useState(false)
  const [activity, touched] = useState(0)
  const reduce = useMotion(s.prefs).lyrics
  const { translation, romaji, furigana, lyricReadingFirst, lyricHideOriginal } = s.prefs
  // One interruptible transition for the whole document, independent of clock ticks.
  usePaneMotion(ref, [translation, romaji, furigana, lyricReadingFirst, lyricHideOriginal].join(), reduce)
  const playing = s.playing && (!preview || studio) && !reduce
  const clock = usePlaybackClock(time, playing && !preview, s.session, s.prefs.offset)
  // A word sweep should only update its active voices. The list, menu and
  // scroll effects need a new frame only when a vocal boundary is crossed.
  const timeline = useMemo(() => vocalTimeline(s.lines), [s.lines])
  const position = useSyncExternalStore(clock.subscribe, () => timeline.position(clock.read()))
  const frame = useMemo(() => timeline.frame(position), [timeline, position])
  const index = frame.anchor,
    lastLead = frame.leads.at(-1) ?? index,
    synced = s.lines[0]?.time >= 0
  // Reserve the overlapping lead's space before its first note.
  const next = s.lines[lastLead + 1]
  const anticipate = next && next.time < (s.lines[index]?.endTime ?? -Infinity)
  const tailIndex = anticipate ? lastLead + 1 : lastLead
  const answerDelay = look.duet && look.duetDuration ? duetDelay(s.lines, index, look.hold, look.duetDuration) : 0
  const track = !studio && (!lines.length || menu) ? active(s) : undefined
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
    const id = window.setTimeout(() => {
      const list = ref.current
      if (list?.parentElement?.contains(document.activeElement)) list.focus({ preventScroll: true })
      setReading(false)
    }, s.prefs.follow * 1000)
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
    // A sidecar can replace the loading view after the session starts.
    // Use the mounted reader at seek time, never the one from registration.
    let marked: HTMLDivElement | null = null
    function clearSeek() {
      pendingFocus.current = false
      if (marked) delete marked.dataset.seeking
      marked = null
    }
    function afterSeek() {
      cancelAnimationFrame(resume)
      // Commit the new time once with no CSS interpolation from the old words.
      resume = requestAnimationFrame(() => {
        // A jump within the same cue does not rerun the centering effect.
        if (marked && pendingFocus.current) settleFocus(marked)
        resume = requestAnimationFrame(clearSeek)
      })
    }
    function restart() {
      cancelAnimationFrame(resume)
      clearSeek()
      marked = ref.current
      if (marked) {
        marked.dataset.seeking = 'true'
        pendingFocus.current = true
      }
      cancel()
      reset()
    }
    function visibility() {
      cancel()
      if (!document.hidden) reset()
    }
    if (studio && preview) return cancel
    player.addEventListener('seeking', restart)
    player.addEventListener('seeked', afterSeek)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      cancel()
      player.removeEventListener('seeking', restart)
      player.removeEventListener('seeked', afterSeek)
      cancelAnimationFrame(resume)
      clearSeek()
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [s.session, s.handoff, preview, studio])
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
  const typeface = useLyricFont(s.prefs)
  // A backing vocal and a translation can share a size but differ in
  // weight and width. Cache only layout roles, never text or nodes.
  const metrics = useMemo(() => new Map<string, VoiceMetrics>(),
    [s.session, typeface, s.prefs.fontSize, look.secondary, look.weight, look.tracking, look.column])
  const previousList = useRef<{ element: HTMLDivElement; session: number; anchor: number; offset: number }>(undefined)
  const previousLeads = useRef<number[]>([])
  const entranceAge = useEffectEvent(() => frame.leads[0] === index
    ? missedEntrance(clock.read(), s.lines[index].time, media.playbackRate) : 0)
  useLayoutEffect(() => {
    const el = ref.current
    const running = springs.current
    function stop() {
      for (const a of running) a.cancel()
      running.clear()
    }
    const prior = previousList.current
    const fresh = prior?.element !== el
    const changed = fresh || prior?.session !== s.session
    const previousLead = previousLeads.current[0]
    const handoff = !changed && previousLeads.current.slice(1).includes(index)
    previousLeads.current = frame.leads
    // A new track may render an empty shell before the sidecar arrives.
    // Anchor the first real cue directly, even if the session is already known.
    previousList.current = el && synced ? { element: el, session: s.session, anchor: index, offset: s.prefs.offset } : undefined
    if (!el || reading || menu || !synced) {
      stop()
      if (el && changed) el.scrollTop = 0
      return
    }
    const target = Math.max(0, lyricScrollTarget(s.lines, index, tailIndex))
    const row = el.children[target] as HTMLElement
    if (!row) {
      stop()
      return
    }
    const last = (el.children[Math.max(target, tailIndex)] as HTMLElement | undefined) ?? row
    const center = () => positionLyrics(el, row, last, look)
    const duet = row.hasAttribute('data-singer')
    const duration = duet ? look.duetDuration : look.duration
    const jump = changed || index < previousLead || (!s.playing && index !== previousLead) || (preview && !studio)
    // The media element can finish seeking before React receives the new
    // snapshot. Include that commit in the same no-transition style pass.
    // A freshly mounted list has no preceding visual state to transition from.
    const mark = !fresh && jump && !el.hasAttribute('data-seeking') && !el.hasAttribute('data-scrubbing')
    if (mark) el.dataset.seeking = 'true'
    const previous = el.scrollTop
    center()
    const delta = el.scrollTop - previous
    // Reading scrollTop above has already resolved the new styles. End
    // only transitions actually started by this jump, avoiding a second
    // style pass on every off-screen row just to toggle transition:none.
    if (mark || el.dataset.seeking || (!preview && media.seeking)) {
      settleFocus(el)
      pendingFocus.current = false
    }
    if (mark) delete el.dataset.seeking
    if (
      jump ||
      reduce ||
      !duration ||
      (studio && !s.playing) || (!preview && media.seeking) ||
      el.dataset.seeking ||
      el.hasAttribute('data-covered') ||
      Math.abs(delta) > el.clientHeight
    ) {
      stop()
    } else if (Math.abs(delta) >= 1) {
      // Send only the two endpoints to each moving layer. All rows in the
      // wave share the sampled easing, with their own additive delay.
      const easing = duet ? scrollEase.duet : look.smooth ? scrollEase.wide :
        handoff ? scrollEase.handoff : scrollEase.regular
      const template = new KeyframeEffect(null, { translate: ['0 ' + delta + 'px', '0 0px'] },
        { duration, easing, composite: 'add', fill: 'backwards' })
      // Measure the union of both viewports before starting any animations.
      // Keep one extra row on either side for overlapping springs and glow.
      const top = Math.min(previous, el.scrollTop)
      const bottom = Math.max(previous, el.scrollTop) + el.clientHeight
      let first = Math.max(0, target - 3)
      let end = Math.min(el.children.length - 1, target + 3)
      while (first > 0 && (el.children[first] as HTMLElement).offsetTop > top) first--
      while (end < el.children.length - 1 && (el.children[end] as HTMLElement).offsetTop < bottom) end++
      first = Math.max(0, first - 1)
      // Date the whole cascade once. play() would put every row on a
      // pending start until the compositor acknowledges the next commit.
      const live = regular && s.playing && !preview && !media.paused
      const age = live && !handoff && prior?.offset === s.prefs.offset && prior.anchor + 1 === index
        ? entranceAge() : 0
      const start = live ? (age ? performance.now() - age : document.timeline.currentTime) : null
      for (let i = first; i <= end; i++) {
        const rank = (i - target) * Math.sign(delta) + 1
        const delay = duet ? (previousLead === index - 1 ? answerDelay : 0) : handoff ? 0 :
          (look.smooth ? wideRowDelay(rank) / 15 : rowDelay(rank) / 48) * look.stagger
        if (age >= duration + delay) continue
        const effect = new KeyframeEffect(template)
        effect.target = el.children[i]
        effect.updateTiming({ delay })
        const animation = new Animation(effect, document.timeline)
        if (start == null) animation.play()
        else animation.startTime = start
        running.add(animation)
        animation.onfinish = () => running.delete(animation)
      }
    }
    const reflow = () => {
      const before = el.scrollTop
      center()
      if (Math.abs(el.scrollTop - before) >= 1) stop()
    }
    el.addEventListener('lyricfront', reflow)
    // A wrapped cue can cross the viewport several times without a change
    // of line. Follow its front and any late measurement during a drag.
    if (preview && !studio && !row.hasAttribute('data-overflow-cue') && !last.hasAttribute('data-overflow-cue'))
      return () => el.removeEventListener('lyricfront', reflow)
    const resize = new ResizeObserver(reflow)
    resize.observe(el)
    resize.observe(row)
    if (last !== row) resize.observe(last)
    let disposed = false
    if (document.fonts.status === 'loading') void document.fonts.ready.then(() => {
      if (!disposed) reflow()
    })
    return () => {
      disposed = true
      el.removeEventListener('lyricfront', reflow)
      resize.disconnect()
    }
  }, [
    index,
    lastLead,
    tailIndex,
    s.playing,
    reduce,
    preview,
    typeface,
    studio,
    answerDelay,
    look,
    reading,
    menu,
    synced,
    s.prefs.fontSize,
    s.prefs.lyricAlign,
    s.prefs.translation,
    s.prefs.lyricReadingFirst,
    s.prefs.lyricHideOriginal,
    s.prefs.offset,
    regular,
    s.lines,
    s.session
  ])
  // Open the reader on the exact occurrence chosen in Folia. Repeated text
  // cannot identify a row and a reading-only jump must not seek the player.
  useLayoutEffect(() => {
    const list = ref.current
    if (initialGap === undefined || !list || !synced) return
    let index = 0
    for (const row of list.querySelectorAll<HTMLElement>('[data-unplaced]')) {
      if (!row.textContent?.trim() || index++ !== initialGap) continue
      setReading(true)
      row.dataset.syncMatch = ''
      row.scrollIntoView({ block: 'center', behavior: 'instant' })
      return () => { delete row.dataset.syncMatch }
    }
  }, [initialGap, synced, s.session])
  if (s.lyricGraphic)
    return <LyricClock.Provider value={clock}>
      <ClockedGraphic key={s.lyricGraphic} revision={s.lyricGraphic} session={s.session} />
    </LyricClock.Provider>
  if (!s.lines.length)
    return (
      <div className="no-lyrics">
        <span>
          {s.loadingLyrics && <BusyIcon />}
          {emptyLyricsMessage(s, en)}
        </span>
        {track && !studio && (
          <button className="pill" onClick={() => send({ type: 'openLyrics' })}><Icon name="lyricOpen" size={15} cls="action-symbol" />
            {cn('打开歌词文件', 'Open lyrics file')}
          </button>
        )}
      </div>
    )
  return (
    <section className="words" style={style} data-regular-reader={regular || undefined}
      data-spacious={look.spacious || undefined} data-compact={look.compact || undefined}
      data-centered={look.centered || undefined}>
      <div
        role="group"
        aria-label={cn('歌词', 'Lyrics')}
        aria-description={synced
          ? cn('方向键选择歌词，回车定位，Home 恢复跟随', 'Arrow keys to choose a line, Enter to jump, Home to follow')
          : cn('方向键阅读歌词，Home 回到开头', 'Arrow keys to read, Home to return to the top')}
        tabIndex={0}
        ref={ref}
        data-scrubbing={preview && !studio || undefined}
        className={
          'lyric-scroll' +
          (reduce ? ' low-motion' : '') +
          (reading ? ' reading' : '') +
          (synced ? '' : ' untimed') +
          (playing ? ' playing' : '')
        }
        style={{ textAlign: s.prefs.lyricAlign, '--align': s.prefs.lyricAlign,
          '--duet-hold': answerDelay + 'ms' } as CSSProperties}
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
          touch.current = e.pointerType === 'touch'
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
          if (touch.current || suppressClick.current || (e.target as HTMLElement).closest('.stamp'))
            e.stopPropagation()
        }}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
            const row = (e.target as HTMLElement).closest<HTMLElement>('.line')
            const l = row ? voiceAt(row, s.lines[Number(row.dataset.index)], e.target) : s.lines[index]
            if (l) {
              e.preventDefault()
              void copyLine(l, s.prefs.translation)
            }
            return
          }
          if (e.ctrlKey || e.altKey || e.metaKey) return
          const list = e.currentTarget
          if (e.key === 'Home' || (reading && e.key === 'Escape')) {
            e.preventDefault()
            e.stopPropagation()
            list.focus({ preventScroll: true })
            reset()
            if (!synced) list.scrollTop = 0
          } else if (e.key === 'PageUp' || e.key === 'PageDown') {
            e.preventDefault()
            e.stopPropagation()
            list.focus({ preventScroll: true })
            read()
            list.scrollTop += list.clientHeight * (e.key === 'PageUp' ? -0.8 : 0.8)
          } else if (['ArrowDown', 'ArrowUp', 'End'].includes(e.key)) {
            e.preventDefault()
            e.stopPropagation()
            read()
            moveReadingFocus(list, e.key)
          }
        }}
      >
        <LyricClock.Provider value={clock}>
          <Appearance.Provider value={look}>
            <ReaderMetrics.Provider value={metrics}>
              <LyricRows s={s} frame={frame} total={total} en={en} studio={studio} setReading={setReading} reduce={reduce} />
            </ReaderMetrics.Provider>
          </Appearance.Provider>
        </LyricClock.Provider>
      </div>
      {!synced && (
        <small className="lyric-unsynced">
          {cn('歌词暂无时间轴，可手动滚动', 'Unsynced lyrics · scroll to read')}
        </small>
      )}
      <Reveal mode="overlay" className="lyric-return">
        {reading && synced && (
          <button className="pill follow" onClick={() => {
            ref.current?.focus({ preventScroll: true })
            reset()
          }}>
            <CornerDownLeft size={16} />
            {cn('回到当前行', 'Follow')}
          </button>
        )}
      </Reveal>
      {menu && selected && (
        <PopupMenu
          cls="lyric-menu"
          anchor={menu}
          label={cn('歌词菜单', 'Lyric menu')}
          close={() => showMenu(null)}
        >
          <TimingLabel line={selected} s={s} en={en} />
          {selected.time >= 0 && (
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
          {track?.source && !track.video && lyricSources.includes(track.source) && (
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
          {selected.time >= 0 && (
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

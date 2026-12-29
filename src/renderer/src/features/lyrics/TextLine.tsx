import { regularDefaults } from '../../../../shared/regularAppearance'
import { createContext, memo, useContext, useState, useRef, useLayoutEffect, useMemo, type CSSProperties } from 'react'
import type { ReadingLine } from '../../../../core/lyricReading'
import { lyricWords } from '../../../../core/lyrics'
import { paintWords, paintedProgress, type PaintedWord } from '../../../../core/lyricLayout'
import { wordMotion, wordFocus, wideGlyph, wideLift, duetLift, sungLift, sustainedGlyph, sustainedSweep } from '../../../../core/motion'
import { rubyText } from './RubyText'
import { useWordTime } from './useLyricClock'

export const Appearance = createContext(regularDefaults)
export type VoiceMetrics = { font: string; tracking: string; width: number }
export const ReaderMetrics = createContext<Map<string, VoiceMetrics> | null>(null)
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

// 画布文字测量为同步操作。并发声部复用底层缓冲，不保留歌词或旧字体设置。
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

type TextLineProps = { line: ReadingLine; reduce: boolean; typeface?: string } & (
  | { desktopTime: number; end?: never; fontSize?: never; voiceStyle?: never }
  | { end: number; desktopTime?: never; fontSize: number; voiceStyle: string }
)

export function TimedReading({ line }: { line: ReadingLine }) {
  return <>{rubyText(line, line.text, 0, useWordTime())}</>
}

export function TextLine({ line, desktopTime, end, reduce, fontSize, typeface, voiceStyle }: TextLineProps) {
  const now = useWordTime()
  const look = useContext(Appearance)
  const clock = desktopTime ?? now
  const desktop = desktopTime !== undefined
  const text = useRef<HTMLSpanElement>(null)
  // 替换声部复用同列、字重和字号的上次测量，长音可直接挂载各字形，无需下次提交替换整个词。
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
    // 已缓存角色在本次提交使用上次尺寸，布局后由首次尺寸观察结果校正。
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
  // 逐词结束 350 毫秒后抬升和光晕均已稳定。
  const rests = useMemo(() => words.map((w, i) =>
    i > 0 && w.startTime - words[i - 1].endTime >= 0.35
  ), [words])
  const glyphs = useMemo(() => {
    if (desktop || !timed || !font) return []
    const ctx = measureContext(font, tracking)
    if (!ctx) return []
    return words.map((w) => {
      // 保持连写片段、换行片段与空白原样。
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
      // 逐字动效不能在英文单词内部引入换行。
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
  const intervals = useMemo(() => offsets?.map((start, i) => {
    if (start < 0) return
    const times = line.furigana?.filter(n => n.end > start && n.start < start + words[i].text.length)
      .flatMap(n => n.words ?? [])
    if (times?.length) return { from: times[0].startTime, to: times[times.length - 1].endTime }
  }), [line, offsets, words])
  let frontIndex = -1
  let completed = -1
  const entrance = Math.min(1, Math.max(0, (clock - line.time) / 0.07))
  const envelope = desktop ? entrance : Math.min(entrance, Math.max(0, (end - clock) / 0.14))
  const motion = words.map((w, i) => {
    const progress = paintedProgress(words, i, clock)
    if (!desktop && frontIndex < 0 && w.text.trim()) {
      // 休止时保留最后唱到的可见行，超长句的下一词可能位于另一屏。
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
    // 单个定时乐句可能换行，光晕与抬升跟随进度边缘，避免同时点亮所有行。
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
    // 扫光推进时仅超长句需要重新测量。
    const span = text.current
    if (desktop || !span?.closest('[data-overflow-cue]')) return
    span.dispatchEvent(new Event('lyricfront', { bubbles: true }))
  }, [desktop, frontIndex])
  if (!words.length) return <>{rubyText(line, line.text, 0, clock)}</>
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
    const interval = intervals?.[i]
    const gentle = look.soft && timed && !desktop
    const shift = (gentle ? 'scale' in effect ? effect.offset : Math.max(-wideLift, Math.min(offset, lift))
      : Math.min(offset, lift)) * look.lift / 100
    return (
      <WordPaint
        key={i}
        w={w}
        line={line}
        start={offsets?.[i] ?? -1}
        rubyTime={interval ? Math.max(interval.from, Math.min(interval.to, clock)) : undefined}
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

// 同一解码块内时钟可更新多次，仅在词的扫光、邻接或释放状态变化时更新。
const WordPaint = memo(function WordPaint({
  w, line, start, rubyTime, letters, fragment, current, progress, front, tail, desktop,
  reduce, gentle, envelope, glow, shift, blur, fontSize, magnification
}: {
  w: PaintedWord
  line: ReadingLine
  start: number
  rubyTime?: number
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
    return rubyText(line, value, start, rubyTime)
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

export function WaitingDots({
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

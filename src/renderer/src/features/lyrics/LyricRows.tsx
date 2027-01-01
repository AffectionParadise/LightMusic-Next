import { Icon } from '../../ui/Controls'
import { memo, useMemo } from 'react'
import {
  denseCreditCount,
  lyricDepths,
  lyricTracks,
  trackWords,
  type LyricTrack,
  type ReadingLine
} from '../../../../core/lyricReading'
import { lineEnd, type Line } from '../../../../core/lyrics'
import { timestamp, type State } from '../../../../shared/model'
import { api } from '../../audio/audio'
import { rubyText } from './RubyText'
import { type VocalFrame } from '../../../../core/vocals'
import type { LyricRun } from './lyricRun'
import { lyricCopyText, lyricPointerSeek, lyricSeekTime } from './lyricsModel'
import { useLyricFont } from './useLyricFont'
import { TextLine, TimedReading, WaitingDots } from './TextLine'

export function seek(s: Pick<State, 'session' | 'prefs'>, line: Line) {
  if (line.time >= 0)
    void api.send({ type: 'seek', time: lyricSeekTime(line.time, s.prefs.offset), session: s.session })
}

export function copyLine(line: Line, prefs: State['prefs']) {
  const text = lyricCopyText(line, prefs)
  if (text.trim()) return navigator.clipboard.writeText(text)
}

export function voiceAt(row: HTMLElement, line: Line, target: EventTarget | null) {
  const plain = target instanceof Element ? target.closest<HTMLElement>('[data-unplaced]') : null
  if (plain && row.contains(plain)) return { time: -1, text: plain.textContent || '', words: [] }
  const child = target instanceof Element ? target.closest<HTMLElement>('[data-backing]') : null
  return child && row.contains(child) ? (line.backing?.[Number(child.dataset.backing)] ?? line) : line
}

export const LyricRows = memo(function LyricRows({
  s,
  frame,
  runs,
  total,
  en,
  studio,
  setReading,
  reduce
}: {
  s: State
  frame: VocalFrame
  runs: (LyricRun | undefined)[]
  studio: boolean
  total: number
  en: boolean
  reduce: boolean
  setReading: (reading: boolean) => void
}) {
  const typeface = useLyricFont(s.prefs)
  // 首个时间戳前已停在第零行，提前确定相邻行，避免首音触发两个阅读器所有行的滤镜和透明度动画。
  const timed = s.lines[0]?.time >= 0
  const focus = frame.groups.size ? frame.groups : new Set(timed ? [Math.max(0, frame.anchor)] : [])
  const depths = lyricDepths(s.lines, focus)
  const credits = useMemo(() => ({
    head: denseCreditCount(s.lines, 'start'), tail: s.lines.length - denseCreditCount(s.lines, 'end')
  }), [s.lines])
  // 交接时大多数行距离不变且无活动声部，避免每次主唱变化都重建所有声部和时间戳。
  return s.lines.map((_, i) => (
    <LyricRow
      key={i}
      i={i}
      lines={s.lines}
      credit={i < credits.head || i >= credits.tail}
      rapid={!!(runs[i] || runs[i - 1])}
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
  i, lines, credit, rapid, prefs: p, session, total, typeface, en, studio, reduce, setReading,
  voices, current, answering, distance
}: Pick<State, 'lines' | 'prefs' | 'session'> & {
  i: number
  credit: boolean
  rapid: boolean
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
    // 参数预览可以阅读与恢复跟随，但任何手势都不能定位真实歌曲。
    if (studio || l.time < 0) return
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
      if (on && p.wordByWord && original && !words?.length && !p.simulateLyrics && l.furigana?.some(n => n.words?.length))
        return <TimedReading line={l} />
      if (!on || !p.wordByWord || (!words?.length && !(original && p.simulateLyrics)))
        return original ? rubyText(l) : l[track]
      const part = original ? l : { text: l[track]!, words: words!, time: words![0].startTime }
      return (
        <TextLine
          line={part}
          end={original ? end : part.words.at(-1)!.endTime}
          fontSize={p.fontSize * (bg ? 0.77 : 1) * (primary ? 1 : secondary)}
          voiceStyle={`${credit}-${bg}-${primary}-${side ?? 'full'}`}
          typeface={typeface}
          reduce={reduce}
        />
      )
    }
    const hint = p.lyricMouseSeek === 'button'
      ? en ? 'Click the timestamp, press Enter or tap on a touchscreen.' : '点击时间戳或按回车定位，触屏轻点定位'
      : p.lyricMouseSeek === 'single'
        ? en ? 'Click or press Enter to jump. Tap on a touchscreen.' : '单击或按回车定位，触屏轻点定位'
        : en ? 'Double-click or press Enter to jump. Tap on a touchscreen.' : '双击或按回车定位，触屏轻点定位'
    return (
      <div
        key={bg ? backing : 'lead'}
        className={'line-body' + (bg ? ' backing-lyric' : '') + (on ? ' singing' : '')}
        data-backing={backing}
        data-voice={bg ? 'backing' : 'lead'}
        data-agent={l.agent}
        data-side={side}
        data-active={on || undefined}
        role={!studio && l.time >= 0 ? 'button' : undefined}
        aria-label={label ? [label, ...tracks.map(k => l[k])].join(' · ') : undefined}
        data-tip={!studio && l.time >= 0 && !l.kind ? hint : undefined}
        aria-description={!studio && l.time >= 0 && !l.kind ? hint : undefined}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (!studio && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            e.stopPropagation()
            if (l.time >= 0)
              e.currentTarget.closest<HTMLElement>('.lyric-scroll')?.focus({ preventScroll: true })
            locate(l)
          }
        }}
        onClick={(e) => {
          const touch = (e.nativeEvent as globalThis.PointerEvent).pointerType === 'touch'
          if (lyricPointerSeek(p.lyricMouseSeek, e.detail, touch, false)) locate(l)
        }}
        onDoubleClick={(e) => {
          e.stopPropagation()
          if (lyricPointerSeek(p.lyricMouseSeek, e.detail, false, true)) locate(l)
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
      data-credit={credit || undefined}
      data-rapid={rapid || undefined}
      data-singer={l.singer}
      data-answering={l.singer && answering || undefined}
      data-wait={l.kind === 'instrumental' || undefined}
      aria-current={current || undefined}
      className={voices ? 'line now' : 'line'}
      data-distance={distance}
      data-paired={paired || undefined}
      aria-description={studio ? undefined : en ? 'Right-click for lyric options' : '右键打开歌词菜单'}
      onClick={e => {
        if (e.target === e.currentTarget && e.detail === 1 && p.lyricMouseSeek === 'single') locate(l)
      }}
      onDoubleClick={() => { if (p.lyricMouseSeek === 'double') locate(l) }}
    >
      {/* 工作室允许阅读，不提供跳播用的时间戳控件。 */}
      {!studio && l.time >= 0 && (
        <button
          className="stamp"
          tabIndex={-1}
          type="button"
          aria-label={(en ? 'Seek to ' : '定位到 ') + timestamp(lyricSeekTime(l.time, p.offset))}
          onClick={(e) => {
            if (e.detail < 2) locate(l)
          }}
        >
          <Icon name="seekLine" size={11} />
          {timestamp(lyricSeekTime(l.time, p.offset))}
        </button>
      )}
      {unplaced(l.before)}
      {voice(l, i)}
      {l.backing?.map((part, j) => voice(part, i, j))}
      {unplaced(l.after)}
    </div>
  )
})

export type Target = { voice: Line; x: number; y: number; session: number }

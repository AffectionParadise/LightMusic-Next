import { regularDefaults } from '../../../../shared/regularAppearance'
import { regularStyle } from './regularAppearance'
import { nextPhrase, phraseTiming } from '../../../../core/lyricFocus'
import './readingDepth.css'
import { invalidateLyricArea } from '../../lib/lyricBackdrop'
import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { memo, useState, useEffect, useEffectEvent, useRef, useLayoutEffect, useMemo, useSyncExternalStore, type CSSProperties, type PointerEvent } from 'react'
import { GraphicLyrics } from './GraphicLyrics'
import { Reveal } from '../../ui/Disclosure'
import { usePaneMotion } from '../../lib/useMotion'
import { duetDelay, lyricDepths, lyricScrollTarget, lyricTracks, trackWords, type LyricTrack, type ReadingLine } from '../../../../core/lyricReading'
import { emptyLyricsMessage, TimingLabel, useReadingLines } from './LyricStatus'
import { positionLyrics, moveReadingFocus } from './lyricViewport'
import { CornerDownLeft } from 'lucide-react'
import { lineEnd, type Line } from '../../../../core/lyrics'
import { active, timestamp, type State } from '../../../../shared/model'
import { lyricSources } from '../../../../shared/sources'
import { api, media } from '../../audio/audio'
import { rowSpring, handoffSpring, rowDelay, wideRowCurve, wideRowDelay, duetRowCurve } from '../../../../core/motion'
import { rubyText } from './RubyText'
import { Choice, PopupMenu } from '../../ui/Popups'
import { useMotion } from './useVocalFrame'
import { missedEntrance } from './readerClock'
import { vocalTimeline, type VocalFrame } from '../../../../core/vocals'
import { useLyricFont } from './useLyricFont'
import type { Shared } from '../../lib/appContract'
import { LyricClock, useWordTime, usePlaybackClock } from './useLyricClock'
import { TextLine, Appearance, ReaderMetrics, type VoiceMetrics, WaitingDots } from './TextLine'

export { TextLine }

function ClockedGraphic({ revision, session }: { revision: number; session: number }) {
  const time = useWordTime()
  return <GraphicLyrics revision={revision} session={session} time={time} />
}

// 采样值表示剩余距离。按原时间设置 linear() 停靠点，保留轻微过冲和采样间的移动。
const displacement = (curve: number[]) => 'linear(' + curve.map(value => 1 - value).join(',') + ')'
const scrollEase = {
  duet: displacement(duetRowCurve), wide: displacement(wideRowCurve),
  handoff: displacement(handoffSpring), regular: displacement(rowSpring)
}

function settleFocus(list: HTMLDivElement) {
  for (const animation of list.getAnimations({ subtree: true })) {
    if (animation instanceof CSSTransition && animation.playState !== 'finished' &&
      ['filter', 'opacity', 'transform', 'color'].includes(animation.transitionProperty) &&
      animation.effect instanceof KeyframeEffect &&
      animation.effect.target?.matches('.line, .line-body, .line-body p')) animation.finish()
  }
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
  upcoming,
  total,
  en,
  studio,
  setReading,
  reduce
}: {
  s: State
  frame: VocalFrame
  upcoming?: ReturnType<typeof nextPhrase>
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
  // 交接时大多数行距离不变且无活动声部，避免每次主唱变化都重建所有声部和时间戳。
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
      ahead={!!upcoming && i >= upcoming.start && i < upcoming.end && !s.lines[i].kind}
      past={i < frame.anchor && depths[i] === 1 && !s.lines[i].kind}
      current={i === frame.anchor}
      answering={i + 1 === frame.anchor && frame.groups.has(frame.anchor)}
      distance={timed ? depths[i] : undefined}
    />
  ))
})

const LyricRow = memo(function LyricRow({
  i, lines, prefs: p, session, total, typeface, en, studio, reduce, setReading, voices, current, answering, distance, ahead, past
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
  ahead: boolean
  past: boolean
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
          // 鼠标单击保留焦点便于复制，辅助操作与触屏轻触无需二次点击。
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
      data-ahead={ahead || undefined}
      data-past={p.style === 'normal' && past && !voices || undefined}
      data-paired={paired || undefined}
      aria-description={en ? 'Right-click for lyric options' : '右键打开歌词菜单'}
      onDoubleClick={() => locate(l)}
    >
      {/* 不可交互的工作室不暴露时间戳控件。 */}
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
  // 整份文档共用一次可中断过渡，与时钟更新无关。
  usePaneMotion(ref, [translation, romaji, furigana, lyricReadingFirst, lyricHideOriginal].join(), reduce)
  const playing = s.playing && (!preview || studio) && !reduce
  const clock = usePlaybackClock(time, playing && !preview, s.session, s.prefs.offset)
  // 逐词扫光仅更新活动声部，跨越声部边界才刷新列表、菜单和滚动效果。
  const timeline = useMemo(() => vocalTimeline(s.lines), [s.lines])
  const position = useSyncExternalStore(clock.subscribe, () => timeline.position(clock.read()))
  const frame = useMemo(() => timeline.frame(position), [timeline, position])
  const index = frame.anchor,
    lastLead = frame.leads.at(-1) ?? index,
    synced = s.lines[0]?.time >= 0
  // 叠加主唱开始前预留空间。
  const phrase = useMemo(() => nextPhrase(s.lines, timeline.timeAt(position)), [s.lines, timeline, position])
  const wait = s.lines[index]?.kind === 'instrumental'
  const readyToRead = useSyncExternalStore(clock.subscribe, () => !wait || phrase.time - clock.read() <= 1.2)
  const next = s.lines[lastLead + 1]
  const anticipate = next && next.time < (s.lines[index]?.endTime ?? -Infinity)
  const tailIndex = anticipate ? lastLead + 1 : lastLead
  const scrollTarget = lyricScrollTarget(s.lines, index, tailIndex)
  // 紧贴主句的声部标签与主句只滚动一次，不能把标签的几毫秒当成整次换行的预算。
  const nextScroll = scrollTarget > index ? nextPhrase(s.lines, s.lines[scrollTarget].time).time : phrase.time
  const gap = nextScroll - timeline.timeAt(position)
  const answerDelay = look.duet && look.duetDuration ? duetDelay(s.lines, index, look.hold, look.duetDuration) : 0
  const timing = phraseTiming((s.lines[index] as ReadingLine | undefined)?.singer ? look.duetDuration : look.duration,
    regular && !wait ? gap : Infinity, s.prefs.speed, look.stagger, answerDelay)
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
    // 会话开始后附属歌词可能替换加载视图，跳转时使用当前挂载的阅读器。
    let marked: HTMLDivElement | null = null
    function clearSeek() {
      pendingFocus.current = false
      if (marked) delete marked.dataset.seeking
      marked = null
    }
    function afterSeek() {
      cancelAnimationFrame(resume)
      // 新时间一次提交，不从旧词触发样式插值。
      resume = requestAnimationFrame(() => {
        // 同一句内跳转不重新触发居中。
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
  // 伴唱与译文即使字号相同，字重和宽度也可能不同。只缓存布局角色，不保留文字或节点。
  const metrics = useMemo(() => new Map<string, VoiceMetrics>(),
    [s.session, typeface, s.prefs.fontSize, look.secondary, look.weight, look.tracking, look.column])
  const previousList = useRef<{ element: HTMLDivElement; session: number; anchor: number; offset: number }>(undefined)
  const previousLeads = useRef<number[]>([])
  useLayoutEffect(() => {
    if (!regular || studio) return
    invalidateLyricArea()
    return invalidateLyricArea
  }, [regular, studio, reading, readyToRead, frame, synced, s.prefs.theme])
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
    // 新曲附属歌词载入前可能只渲染空壳，首句真实歌词直接定位，即使会话已知。
    previousList.current = el && synced ? { element: el, session: s.session, anchor: index, offset: s.prefs.offset } : undefined
    if (!el || reading || menu || !synced) {
      stop()
      if (el && changed) el.scrollTop = 0
      return
    }
    const target = Math.max(0, scrollTarget)
    const row = el.children[target] as HTMLElement
    if (!row) {
      stop()
      return
    }
    const last = (el.children[Math.max(target, tailIndex)] as HTMLElement | undefined) ?? row
    const center = () => {
      positionLyrics(el, row, last, look)
      if (regular && !studio) invalidateLyricArea()
    }
    const duet = row.hasAttribute('data-singer')
    const duration = timing.duration, stagger = timing.stagger, hold = timing.hold
    const jump = changed || index < previousLead || (!s.playing && index !== previousLead) || (preview && !studio)
    // 媒体跳转可能早于 React 收到新快照结束。该次提交也禁用过渡，新挂载列表没有可过渡的旧状态。
    const mark = !fresh && jump && !el.hasAttribute('data-seeking') && !el.hasAttribute('data-scrubbing')
    if (mark) el.dataset.seeking = 'true'
    const previous = el.scrollTop
    center()
    const delta = el.scrollTop - previous
    // 上方读取滚动位置已解析新样式，仅终止本次跳转触发的过渡，避免为了关闭动画再次计算所有屏外行。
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
      // 每个移动图层只传两个端点，各行共用采样缓动曲线并叠加各自延迟。
      const easing = duet ? scrollEase.duet : look.smooth ? scrollEase.wide :
        handoff ? scrollEase.handoff : scrollEase.regular
      const template = new KeyframeEffect(null, { translate: ['0 ' + delta + 'px', '0 0px'] },
        { duration, easing, composite: 'add', fill: 'backwards' })
      // 开始动画前测量两个视口的并集，各多留一行容纳弹簧位移和光晕。
      const top = Math.min(previous, el.scrollTop)
      const bottom = Math.max(previous, el.scrollTop) + el.clientHeight
      let first = Math.max(0, target - 3)
      let end = Math.min(el.children.length - 1, target + 3)
      while (first > 0 && (el.children[first] as HTMLElement).offsetTop > top) first--
      while (end < el.children.length - 1 && (el.children[end] as HTMLElement).offsetTop < bottom) end++
      first = Math.max(0, first - 1)
      // 整段级联共用起始时刻，逐行调用 play() 会使所有行等待合成器确认下次提交。
      const live = regular && s.playing && !preview && !media.paused
      // 短句连续交接时继承各行屏幕上的剩余位移，终止旧弹簧，避免多个合成动画相加。
      const interrupted = new Map<Element, number>()
      if (running.size) {
        for (const animation of running) {
          const node = (animation.effect as KeyframeEffect | null)?.target
          if (!node || animation.playState === 'finished') continue
          const dy = parseFloat(getComputedStyle(node).translate.split(' ')[1])
          if (Number.isFinite(dy)) interrupted.set(node, dy)
        }
        stop()
      }
      const age = !interrupted.size && live && !handoff && prior?.offset === s.prefs.offset && prior.anchor + 1 === index
        ? entranceAge() : 0
      const start = live ? (age ? performance.now() - age : document.timeline.currentTime) : null
      for (let i = first; i <= end; i++) {
        const rank = (i - target) * Math.sign(delta) + 1
        const carry = interrupted.get(el.children[i])
        const delay = carry !== undefined ? 0 : duet ? (previousLead === index - 1 ? hold : 0) : handoff ? 0 :
          (look.smooth ? wideRowDelay(rank) / 15 : rowDelay(rank) / 48) * stagger
        if (age >= duration + delay) continue
        const effect = new KeyframeEffect(template)
        if (carry) effect.setKeyframes({ translate: ['0 ' + (delta + carry) + 'px', '0 0px'] })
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
    // 同一句换行后可能跨越多个视口，拖动时跟随其前缘及迟到的测量结果。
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
    scrollTarget,
    phrase.time,
    wait,
    s.prefs.speed,
    s.playing,
    reduce,
    preview,
    typeface,
    studio,
    timing.duration,
    timing.stagger,
    timing.hold,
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
  // 按 Folia 中选择的具体位置打开阅读器，重复文本不能定位行，仅阅读跳转不能改变播放进度。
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
          '--duet-hold': timing.hold + 'ms' } as CSSProperties}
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
              <LyricRows s={s} frame={frame} upcoming={regular && synced && readyToRead ? phrase : undefined} total={total} en={en} studio={studio} setReading={setReading} reduce={reduce} />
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

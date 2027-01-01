import { useEffectEvent, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import type { VocalFrame } from '../../../../core/vocals'
import type { State } from '../../../../shared/model'
import type { RegularAppearance } from '../../../../shared/regularAppearance'
import { lyricScrollTarget } from '../../../../core/lyricReading'
import { media } from '../../audio/audio'
import { positionLyrics } from './lyricViewport'
import type { LyricRun } from './lyricRun'
import { lyricScrollMotion } from './lyricScrollMotion'
import { lyricLocator } from './lyricLocator'
import { missedEntrance } from './readerClock'
import { useLyricFont } from './useLyricFont'
import type { VoiceMetrics } from './readerContext'

// 跳转时只结束歌词焦点样式的过渡，保留其他控件和逐字效果。
function settleFocus(list: HTMLDivElement) {
  for (const animation of list.getAnimations({ subtree: true })) {
    if (animation instanceof CSSTransition && animation.playState !== 'finished' &&
      ['filter', 'opacity', 'transform', 'color'].includes(animation.transitionProperty) &&
      animation.effect instanceof KeyframeEffect &&
      animation.effect.target?.matches('.line, .line-body, .line-body p')) animation.finish()
  }
}

type ScrollOptions = {
  ref: RefObject<HTMLDivElement | null>
  s: Pick<State, 'session' | 'handoff' | 'prefs' | 'playing' | 'lines' | 'lyricDocument'>
  look: RegularAppearance
  frame: VocalFrame
  runs: (LyricRun | undefined)[]
  clock: { read: () => number }
  preview: boolean
  studio: boolean
  sampleLoop: boolean
  regular: boolean
  playing: boolean
  reduce: boolean
  synced: boolean
  blocked: boolean
  reset: () => void
  rate: number
  answerDelay: number
}

// 同一阅读器统一持有滚动补偿、跳转监听与字体测量。换源和卸载时停止旧动画。
export function useLyricScroll({
  ref, s, look, frame, runs, clock, preview, studio, sampleLoop, regular, playing, reduce, synced, blocked, reset,
  rate, answerDelay
}: ScrollOptions) {
  const { translation, romaji, furigana, lyricReadingFirst, lyricHideOriginal } = s.prefs
  const resetReader = useEffectEvent(reset)
  const index = frame.anchor
  const lastLead = frame.leads.at(-1) ?? index
  // 叠加主唱开始前预留空间。
  const next = s.lines[lastLead + 1]
  const anticipate = next && next.time < (s.lines[index]?.endTime ?? -Infinity)
  const tailIndex = anticipate ? lastLead + 1 : lastLead
  const springs = useMemo(lyricScrollMotion, [])
  const locate = useMemo(lyricLocator, [])
  const browse = useMemo(lyricLocator, [])
  const pendingFocus = useRef(false)
  useLayoutEffect(() => {
    resetReader()
    const player = media
    function cancel() {
      springs.stop()
      locate.stop()
      browse.stop()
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
      // 时间轴通知可能晚于歌词时钟。由下一次布局接手弹簧或重定正在运行的定位。
      browse.stop()
      resetReader()
    }
    function visibility() {
      cancel()
      if (!document.hidden) resetReader()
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
  }, [ref, s.session, s.handoff, preview, studio, springs, locate, browse])

  const typeface = useLyricFont(s.prefs)
  // 伴唱与译文即使字号相同，字重和宽度也可能不同。只缓存布局角色，不保留文字或节点。
  const metrics = useMemo(() => new Map<string, VoiceMetrics>(),
    [s.session, typeface, s.prefs.fontSize, look.secondary, look.weight, look.tracking, look.column])
  // 仅按会改变行盒和锚点的值识别排版变化，忽略同值设置的异步副本。
  const layout = useMemo(() => ({}), [
    metrics, look.leading, look.secondaryGap, look.spacing, look.anchor, look.duetSpacing, look.duetAnchor,
    look.spacious, look.compact, look.duet, s.prefs.lyricAlign, translation, romaji, furigana,
    lyricReadingFirst, lyricHideOriginal
  ])
  const previousList = useRef<{
    synced: boolean; document?: number
    prepared?: number; element: HTMLDivElement; session: number; anchor: number; offset: number; layout: typeof layout; blocked: boolean
  }>(undefined)
  const previousLeads = useRef<number[]>([])
  const entranceAge = useEffectEvent(() => frame.leads[0] === index
    ? missedEntrance(clock.read(), s.lines[index].time, media.playbackRate) : 0)
  useLayoutEffect(() => {
    const el = ref.current
    const { stop } = springs
    const prior = previousList.current
    const fresh = prior?.element !== el
    const changed = fresh || prior?.session !== s.session || prior.synced !== synced ||
      (!synced && prior.document !== s.lyricDocument)
    // 拉动滑块时直接跟随新位置。旧弹簧若继续叠加，会把同一乐句推到屏幕外。
    const reflowing = prior && prior.layout !== layout
    // 两个声部间可能只有数毫秒的空档，继续沿用刚才的主唱计算交接停留。
    const previousLead = previousLeads.current[0] ?? prior?.anchor ?? -1
    const handoff = !changed && previousLeads.current.slice(1).includes(index)
    previousLeads.current = frame.leads
    // 静读也有已挂载的文档。暂停、恢复和开关菜单不能把它当作新曲而回顶。
    // 同一会话换稿或从静读转为同步时，仍按新文档首次定位。
    previousList.current = el ? {
      element: el, session: s.session, synced, document: s.lyricDocument,
      anchor: index, offset: s.prefs.offset, layout, blocked
    } : undefined
    if (changed || (synced && !blocked) || reduce) browse.stop()
    if (!el || blocked || !synced) {
      locate.stop()
      if (el && blocked && prior && !changed && !reduce) springs.interrupt(el, prior.anchor)
      else stop()
      if (el && changed) el.scrollTop = 0
      return
    }
    const target = Math.max(0, lyricScrollTarget(s.lines, index, tailIndex))
    const row = el.children[target] as HTMLElement
    if (!row) {
      locate.stop()
      stop()
      return
    }
    const last = (el.children[Math.max(target, tailIndex)] as HTMLElement | undefined) ?? row
    // 和声的起止不一定与主唱重合，位置和尺寸监听都要覆盖仍在发声的乐句。
    const rows = [...new Set([row, ...Array.from(frame.groups, i => el.children[i] as HTMLElement), last])]
    const duet = row.hasAttribute('data-singer')
    const duration = duet ? look.duetDuration : look.duration
    const settling = !s.playing && index === previousLead + 1 && springs.arriving(index) && prior?.offset === s.prefs.offset
    const jump = changed || index < previousLead || (!s.playing && index !== previousLead && !settling) ||
      (preview && !studio)
    // 媒体跳转可能早于 React 收到新快照结束。该次提交也禁用过渡，新挂载列表没有可过渡的旧状态。
    const mark = !fresh && jump && !el.hasAttribute('data-seeking') && !el.hasAttribute('data-scrubbing')
    if (mark) el.dataset.seeking = 'true'
    const previous = el.scrollTop
    const seeking = !!el.dataset.seeking || (!preview && media.seeking)
    const waiting = s.lines[index]?.kind === 'instrumental'
    // 稍长一拍的动画可能先于下一句结束。暂停时保留实际使用过的预读位置。
    const prepared = prior?.prepared === target && prior.offset === s.prefs.offset
    const returning = prior?.blocked || locate.active()
    const follow = !returning && !jump && !seeking && !reflowing && (playing || prepared)
    const run = (waiting || follow) && !duet && !handoff && target === index && rows.length === 1
      ? runs[target] : undefined
    if (run && previousList.current) previousList.current.prepared = target
    const center = (origin = el.scrollTop, apply = true) => positionLyrics(el, row, last, rows, look, run,
      runs[target + 1], origin, apply)
    // 先只计算目标并让滚动弹簧准备首帧补偿，调用方在补偿写入后再提交 scrollTop。
    const visible = center(previous, false)
    const scroll = visible?.scroll ?? previous
    const delta = scroll - previous
    const applyScroll = () => {
      if (el.scrollTop !== scroll) el.scrollTop = scroll
    }
    // 上方读取滚动位置已解析新样式，仅终止本次跳转触发的过渡，避免为了关闭动画再次计算所有屏外行。
    if (mark || seeking) {
      settleFocus(el)
      pendingFocus.current = false
    }
    if (mark) delete el.dataset.seeking
    // 首次载入、进度条拖动及后台列表没有可见起点。显式定位与恢复跟随则沿真实列表滑动。
    // 示例时钟把同一句移回中段。必须在这一帧对齐两份副本，真实歌曲回跳仍保留定位动画。
    const direct = changed || reduce || !duration || (preview && !studio) || el.hasAttribute('data-covered') ||
      (sampleLoop && index < previousLead)
    const overlapping = frame.leads.length > 1
    const navigate = returning || jump || seeking || (!run && Math.abs(delta) > el.clientHeight) ||
      (!run && !handoff && index > previousLead + 1)
    if (direct || (studio && !s.playing && !run && !settling && !navigate)) {
      locate.stop()
      applyScroll()
      stop()
    } else if (navigate) {
      springs.interrupt(el, previousLead)
      locate.move(el, scroll, duration, overlapping ? visible : undefined)
    } else if (run && Math.abs(delta) < 1) {
      applyScroll()
      springs.pause(!playing)
    } else if (Math.abs(delta) >= 1 && visible) {
      const live = regular && s.playing && !preview && !media.paused
      const age = live && !handoff && prior?.offset === s.prefs.offset && prior.anchor + 1 === index
        ? entranceAge() : 0
      const nextTime = s.lines[target + 1]?.time ?? Infinity
      springs.move({
        list: el, target, previous, visible, look, duet, handoff, live, age,
        answerDelay: previousLead === index - 1 ? answerDelay : 0,
        targetScroll: scroll,
        interval: settling ? Infinity : Math.round((nextTime - s.lines[target].time) * 1000) / rate
      })
      applyScroll()
    } else {
      applyScroll()
    }
    const reflow = () => {
      // 新观察器会立即回报一次尺寸。相同目标保持原时钟，字体迟到才重定向。
      if (locate.active()) {
        const next = center(el.scrollTop, false)
        if (next) locate.move(el, next.scroll, duration, overlapping ? next : undefined)
        return
      }
      // 播放中的密集换行由当前滚动弹簧接管。ResizeObserver 可能在同一帧
      // 看到字形上浮和行高变化，立即重算会把平滑过渡改写成一次跳行。
      if (springs.busy() && s.playing && !preview && !media.seeking) return
      const before = el.scrollTop
      center(before)
      if (Math.abs(el.scrollTop - before) >= 1 || el.hasAttribute('data-vocal-stack')) stop()
    }
    el.addEventListener('lyricfront', reflow)
    // 同一句换行后可能跨越多个视口，拖动时跟随其前缘及迟到的测量结果。
    if (preview && !studio && !row.hasAttribute('data-overflow-cue') && !last.hasAttribute('data-overflow-cue'))
      return () => el.removeEventListener('lyricfront', reflow)
    const resize = new ResizeObserver(reflow)
    resize.observe(el)
    for (const active of rows) resize.observe(active)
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
    frame,
    tailIndex,
    s.playing,
    playing,
    runs,
    reduce,
    preview,
    studio,
    sampleLoop,
    answerDelay,
    look,
    layout,
    blocked,
    ref,
    synced,
    s.prefs.offset,
    rate,
    springs,
    locate,
    browse,
    regular,
    s.lines,
    s.lyricDocument,
    s.handoff,
    s.session
  ])
  return { metrics, browse }
}

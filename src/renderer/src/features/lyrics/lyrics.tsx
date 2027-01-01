import { regularDefaults } from '../../../../shared/regularAppearance'
import { regularStyle } from './regularAppearance'
import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import {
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
import { verticalWheel } from '../../lib/wheel'
import { duetDelay } from '../../../../core/lyricReading'
import { emptyLyricsMessage, TimingLabel, useReadingLines } from './LyricStatus'
import { moveReadingFocus } from './lyricViewport'
import { CornerDownLeft } from 'lucide-react'
import { active, timestamp } from '../../../../shared/model'
import { lyricSources } from '../../../../shared/sources'
import { lyricRun } from './lyricRun'
import { useLyricScroll } from './useLyricScroll'
import { referenceTrack } from './slowAlignment'
import { Choice, PopupMenu } from '../../ui/Popups'
import { useMotion } from './useVocalFrame'
import { vocalTimeline } from '../../../../core/vocals'
import { useSongTiming } from './SongTiming'
import type { Shared } from '../../lib/appContract'
import { LyricClock, useWordTime, usePlaybackClock } from './useLyricClock'
import { Appearance, ReaderMetrics } from './readerContext'
import { type Target, voiceAt, copyLine, LyricRows, seek } from './LyricRows'
import { lyricPlaybackRate, lyricReaderClassName, lyricSeekTime } from './lyricsModel'

export { TextLine } from './TextLine'

function ClockedGraphic({ revision, session }: { revision: number; session: number }) {
  const time = useWordTime()
  return <GraphicLyrics revision={revision} session={session} time={time} />
}

type Drag = { id: number; x: number; y: number; active: boolean }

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
  sampleLoop = false,
  studio = false
}: Shared & { time: number; total: number; preview: boolean; studio?: boolean; sampleLoop?: boolean; initialGap?: number }) {
  const lines = useReadingLines(state)
  const regular = state.prefs.style === 'normal'
  const timingKey = useSongTiming(state, regular)
  const adjustment = state.prefs.normalLyricOffsets?.[timingKey] ?? 0
  // 行定位、双击跳转和高亮都使用同一有效偏移，原始时间轴与全局设置保持独立。
  const s = useMemo(() => ({ ...state, lines, prefs: adjustment
    ? { ...state.prefs, offset: state.prefs.offset + adjustment / 1000 } : state.prefs
  }), [state, lines, adjustment])
  const look = regular ? s.prefs.regularLook : regularDefaults
  const style = useMemo(() => regular ? regularStyle(look, s.prefs.fontSize) : undefined,
    [regular, look, s.prefs.fontSize])
  const ref = useRef<HTMLDivElement>(null)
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
  const { queue, current, tracks, prefs, tools } = s
  const referenceId = !studio && regular && !reduce && state.prefs.wordByWord &&
    s.lines.some(line => !line.estimatedWordTiming && line.words.length)
    ? referenceTrack(active(s)) : undefined
  const clock = usePlaybackClock(time, playing && !preview, s.session, s.prefs.offset, studio, referenceId)
  // 单曲练习速度优先。独立示例仍按自己的时钟，视频和音频共用同一套换行调度。
  const rate = useMemo(() => {
    return lyricPlaybackRate({
      preview,
      speed: prefs.speed,
      videoSpeed: prefs.videoSpeed,
      notesSpeed: tools?.notes.speed,
      queue,
      current,
      tracks
    })
  }, [preview, prefs.speed, prefs.videoSpeed, tools?.notes.speed, queue, current, tracks])
  // 整段的间距提示与滚动共用同一份判定，逐字推进时不重新测算。
  const runs = useMemo(
    () => regular && !reduce && look.duration
      ? s.lines.map((_, i) => lyricRun(s.lines, i, look.duration, rate)) : [],
    [regular, reduce, look.duration, s.lines, rate]
  )
  // 逐词扫光仅更新活动声部，跨越声部边界才刷新列表、菜单和滚动效果。
  const timeline = useMemo(() => vocalTimeline(s.lines), [s.lines])
  const position = useSyncExternalStore(clock.subscribe, () => timeline.position(clock.read()))
  const frame = useMemo(() => timeline.frame(position), [timeline, position])
  const index = frame.anchor,
    synced = s.lines[0]?.time >= 0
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
  function release(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== e.pointerId) return
    const moved = drag.current.active
    drag.current = null
    if (moved) read()
  }
  function offsetBy(step: number) {
    const offset = step ? Math.round((state.prefs.offset + step) * 1000) / 1000 : 0
    set({ offset: Math.max(-60, Math.min(60, offset)) })
  }
  const { metrics, browse } = useLyricScroll({
    ref, s, look, frame, runs, clock, preview, studio, sampleLoop, regular, playing, reduce, synced,
    blocked: reading || !!menu, reset, rate, answerDelay
  })
  const revealGap = useEffectEvent((list: HTMLDivElement, row: HTMLElement) => {
    browse.move(list, row.offsetTop + (row.offsetHeight - list.clientHeight) / 2, reduce ? 0 : look.duration)
  })
  // 按 Folia 中选择的具体位置打开阅读器，重复文本不能定位行，仅阅读跳转不能改变播放进度。
  useLayoutEffect(() => {
    const list = ref.current
    if (initialGap === undefined || !list || !synced) return
    let index = 0
    for (const row of list.querySelectorAll<HTMLElement>('[data-unplaced]')) {
      if (!row.textContent?.trim() || index++ !== initialGap) continue
      setReading(true)
      row.dataset.syncMatch = ''
      revealGap(list, row)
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
        aria-description={!synced
          ? cn('方向键阅读歌词，Home 回到开头', 'Arrow keys to read, Home to return to the top')
          : studio ? cn('方向键阅读预览，Home 恢复跟随', 'Arrow keys to read the preview, Home to follow')
          : cn('方向键选择歌词，回车定位，Home 恢复跟随', 'Arrow keys to choose a line, Enter to jump, Home to follow')}
        tabIndex={0}
        ref={ref}
        data-scrubbing={preview && !studio || undefined}
        className={lyricReaderClassName({ reduced: reduce, reading, synced, playing })}
        style={{ textAlign: s.prefs.lyricAlign, '--align': s.prefs.lyricAlign,
          '--duet-hold': answerDelay + 'ms' } as CSSProperties}
        onWheel={(e) => {
          if (!verticalWheel(e)) return
          browse.stop()
          // 阅读预览时保留查找框和数字编辑器的焦点，避免触发失焦保存。
          const active = document.activeElement
          if (!e.currentTarget.contains(active) &&
            !active?.matches('input, textarea, select, iframe, [contenteditable=true], [role=slider]'))
            e.currentTarget.focus({ preventScroll: true })
          read()
        }}
        onFocus={(e) => {
          if (e.target !== e.currentTarget && e.target.matches(':focus-visible')) read()
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          if (studio) return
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
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, active: false }
          const target = (e.target as HTMLElement).closest('button,.line-body,.line') ?? e.currentTarget
          target.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d || e.pointerId !== d.id) return
          const distance = d.y - e.clientY
          if (!d.active) {
            if (Math.abs(e.clientX - d.x) >= 3) suppressClick.current = true
            if (Math.abs(distance) < 3) return
            d.active = true
            browse.stop()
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
          if (e.button !== 0 || (suppressClick.current && e.detail > 0)) {
            e.preventDefault()
            e.stopPropagation()
          }
        }}
        onDoubleClickCapture={(e) => {
          if (e.button !== 0 || touch.current || suppressClick.current || (e.target as HTMLElement).closest('.stamp'))
            e.stopPropagation()
        }}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
            const row = (e.target as HTMLElement).closest<HTMLElement>('.line')
            const l = row ? voiceAt(row, s.lines[Number(row.dataset.index)], e.target) : s.lines[index]
            if (l) {
              e.preventDefault()
              void copyLine(l, s.prefs)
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
            if (!synced) browse.move(list, 0, reduce ? 0 : look.duration)
          } else if (e.key === 'PageUp' || e.key === 'PageDown') {
            e.preventDefault()
            e.stopPropagation()
            list.focus({ preventScroll: true })
            read()
            const distance = list.clientHeight * (e.key === 'PageUp' ? -0.8 : 0.8)
            browse.move(list, list.scrollTop + distance, reduce ? 0 : look.duration)
          } else if (['ArrowDown', 'ArrowUp', 'End'].includes(e.key)) {
            e.preventDefault()
            e.stopPropagation()
            read()
            const top = moveReadingFocus(list, e.key)
            if (top === undefined) browse.stop()
            else browse.move(list, top, reduce ? 0 : look.duration)
          }
        }}
      >
        <LyricClock.Provider value={clock}>
          <Appearance.Provider value={look}>
            <ReaderMetrics.Provider value={metrics}>
              <LyricRows s={s} frame={frame} runs={runs} total={total} en={en} studio={studio}
                setReading={setReading} reduce={reduce} />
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
              {cn('定位到此句', 'Seek to line')} · {timestamp(lyricSeekTime(selected.time, s.prefs.offset))}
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
                {adjustment ? cn('全局歌词偏移', 'Global offset') : cn('歌词偏移', 'Lyric offset')}　{state.prefs.offset > 0 ? '+' : ''}
                {state.prefs.offset} s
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

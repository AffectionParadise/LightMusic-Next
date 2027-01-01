import { BusyIcon } from '../../ui/BusyIcon'
import { Ambient } from '../../ui/Ambient'
import { useMotion } from '../../lib/useMotion'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PlaybackToggleIcon } from '../../ui/Controls'
import { useOverflowHint } from '../../ui/Tooltip'
import { tunePatch, type EffectProfile } from '../../../../shared/effectProfiles'
import { parseLyric } from '../../../../core/lyrics'
import { active, type State } from '../../../../shared/model'
import type { Theme } from '../../../../core/theme'
import { Folia } from './Folia'
import { Lyrics } from './lyrics'
import { previewPlayback } from './lyricsModel'

export const sample = parseLyric(
  '[00:00.00]LightMusic\n[00:04.00]夜空落下一颗星\n[00:08.00]Turn up the music\n[00:12.00]沿着节拍 慢慢靠近\n[00:16.00]Stay a little longer'
).map((line,i) => i===0 ? { ...line, sub: '轻音', providedRoman: 'Qing Yin' } : line)
const regularSample = [
  ['青い空', 'Aoi sora', '蓝色的天空', 'Blue sky'],
  ['白い雲', 'Shiroi kumo', '白云', 'White clouds'],
  ['小さな森', 'Chiisana mori', '小树林', 'A little forest'],
  ['春の雨', 'Haru no ame', '春雨', 'Spring rain'],
  ['夜の星', 'Yoru no hoshi', '夜晚的星星', 'Stars at night']
]

// 各轮之间留出一段间奏，便于在空队列中预览紧凑间奏和恢复跟随。
const samplePeriod = (regularSample.length + 1) * 4

function RegularPreview({ s, en, start, duration, running, example, liveTime }: {
  s: State; en: boolean; start: number; duration: number; running: boolean; example: boolean; liveTime?: number
}) {
  // 实际播放沿用播放器媒体时钟。示例或暂停时的试听用本地时钟推进，不跳转歌曲。
  const [time, tick] = useState(start)
  const still = useMotion(s.prefs).lyrics
  const cursor = useRef(start)
  const live = liveTime !== undefined
  const speed = s.prefs.speed
  useLayoutEffect(() => {
    if (liveTime !== undefined) cursor.current = liveTime
    else tick(cursor.current)
  }, [liveTime])
  useEffect(() => {
    if (!running || live) return
    let frame = 0
    let previous = 0
    let sampled = 0
    const advance = (at: number) => {
      if (previous) {
        cursor.current += (at - previous) * speed / 1000
        // 三份副本保证两侧相邻内容一致。末行动画结束后在乐句中段重设基准。
        if (example && cursor.current >= 2 * samplePeriod + 2.5)
          cursor.current = samplePeriod + cursor.current % samplePeriod
        else if (!example && duration > 0) cursor.current %= duration
      }
      previous = at
      if (!still || at - sampled >= 100) {
        sampled = at
        tick(cursor.current)
      }
      frame = requestAnimationFrame(advance)
    }
    function visible() {
      cancelAnimationFrame(frame)
      previous = 0
      if (!document.hidden) frame = requestAnimationFrame(advance)
    }
    visible()
    document.addEventListener('visibilitychange', visible)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [duration, running, still, example, live, speed])
  return <Lyrics s={s} en={en} time={liveTime ?? time} total={duration} preview={!live} studio
    sampleLoop={example} open={() => {}} send={() => {}} set={() => {}} />
}

export type Props = {
  focusSetting?: string
  s: State
  en: boolean
  theme: Theme
  mode: string
  back: () => void
  close: () => void
  time: number
}
export function Preview({
  s,
  en,
  mode,
  theme,
  time,
  profile,
  stageReady,
  keywords
}: Props & { profile: EffectProfile; keywords: string; stageReady: boolean }) {
  // 首次启动约定只在本次挂载读取一次，切歌和来自其他窗口的配置更新不覆盖临时暂停。
  const [initialMode] = useState(s.prefs.lyricPreviewStart)
  const [enabled, play] = useState(initialMode !== 'manual')
  const [audition, auditionWhilePaused] = useState(initialMode !== 'follow' && !s.playing)
  const preview = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(!document.hidden)
  useEffect(() => {
    let intersecting = true
    const update = () => setVisible(intersecting && !document.hidden)
    const observer = new IntersectionObserver(entries => {
      intersecting = entries[entries.length - 1].isIntersecting
      update()
    })
    if (preview.current) observer.observe(preview.current)
    document.addEventListener('visibilitychange', update)
    update()
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  useLayoutEffect(() => {
    if (s.playing) auditionWhilePaused(false)
  }, [s.playing])
  const [fallback, setFallback] = useState('')
  const song = active(s)
  const timed = useMemo(() => s.lines.some((l) => l.time >= 0), [s.lines])
  const regular = mode === 'normal'
  const length = s.duration || (regular ? song?.duration : 0) || 0
  const plain = regular && !!song && s.lines.length > 0 && !timed
  const real = plain || !!(song && timed && (length > 0 || regular))
  const pending = regular && !!song && !real && s.loadingLyrics
  const duration = real ? length : regular ? 3 * samplePeriod : 20
  // 切换队列时保留工作室和用户暂停选择，仅重启时钟，真实时间轴替换示例歌词时同样处理。
  const initial = { session: s.session, real, start: real ? time : regular ? samplePeriod + 8 : 0 }
  const [origin, remember] = useState(initial)
  if (origin.session !== s.session || origin.real !== real) remember(initial)
  const start = origin.start
  const { running, followPlayer } = previewPlayback({
    mode: initialMode, enabled, audition, playing: s.playing, live: regular && real,
    ready: !plain && !pending && visible && stageReady && !s.mini
  })
  function togglePreview() {
    if (!s.playing && !running) auditionWhilePaused(true)
    play(!running)
  }
  const demoDuet = regular && !!(profile.tuning?.regularLook as State['prefs']['regularLook'])?.duet
  const demo = useMemo(() => {
    if (real || pending) return []
    if (!regular) return sample
    const lines = Array.from({ length: regularSample.length * 3 }, (_, index) => {
      const [text, roman, zh, english] = regularSample[index % regularSample.length]
      const time = (index + Math.floor(index / regularSample.length)) * 4
      // 预览使用含末字长音的真实逐音节时序，关闭模拟高亮后仍可用。
      const timed = (phrase: string) => {
        const split = phrase.includes(' ') ? phrase.lastIndexOf(' ') + 1 : phrase.length - 1
        return [phrase.slice(0, split), phrase.slice(split)].map((text, i) => ({
          text, startTime: time + i * 2, endTime: time + (i + 1) * 2
        }))
      }
      const sub = en ? english : zh
      return { time, text, roman, sub, words: timed(text), romanWords: timed(roman), subWords: timed(sub) }
    })
    if (!demoDuet) return lines
    return lines.flatMap((line, i) => {
      if (i % regularSample.length === 0) return [line]
      const text = ['男：', '女：', '男：', '合：'][i % regularSample.length - 1]
      const time = line.time - 0.01
      return [{ time, text, words: [{ text, startTime: time, endTime: line.time }] }, line]
    })
  }, [en, regular, demoDuet, real, pending])
  const state = useMemo(
    () => ({
      ...s,
      playing: running,
      lines: real ? s.lines : demo,
      lyricGraphic: undefined,
      prefs: {
        ...s.prefs,
        style: mode,
        offset: regular && real ? s.prefs.offset : 0,
        speed: regular && real ? s.prefs.speed : 1,
        ...(regular && !real ? { lyricSegments: {} } : {}),
        ...(regular ? profile.tuning : { foliaProfiles: { [mode]: profile } }),
        ...(mode === 'tune' ? { ...tunePatch(profile), tuneKeywords: keywords } : {})
      }
    }),
    [s, running, real, mode, profile, keywords, demo, regular]
  )
  // 工作室使用独立的合成频谱，播放器暂停后不再有新的真实时钟包。
  const clock = useMemo(
    () => ({ session: s.session, time: start, duration, peak: 0, bins: [] }),
    [s.session, start, duration]
  )
  const action = plain ? (en ? 'Untimed lyrics · scroll to read' : '无时间轴，可滚动阅读')
    : running ? (en ? 'Pause preview' : '暂停预览') : en ? 'Play preview' : '继续预览'
  const title = fallback === mode
    ? en ? 'WebGL2 unavailable · Using Partita' : 'WebGL2 不可用，暂用「云阶」'
    : real || pending ? song.title : en ? 'Sample lyrics' : '示例歌词'
  const titleHint = useOverflowHint(title)
  return (
    <div className="fx-audition" ref={preview}>
      {/* 编辑数值时预览可能挂载嵌套帧。 */}
      <div
        className="fx-screen"
        style={!regular && s.prefs.foliaColor === 'original' ? { backgroundColor: '#14141c' } : undefined}
        inert={!regular}
      >
        {!regular && s.prefs.foliaDisplay.background === 'host' && (
          <Ambient s={s} theme={theme} scene="visual" preview suspended={!running || s.mini} />
        )}
        {regular ? (
          <RegularPreview key={real || pending ? s.session : 'example'} s={state} example={!real && !pending}
            start={real || pending ? time : samplePeriod + 8}
            liveTime={visible && !s.mini && (followPlayer || pending) ? time : undefined}
            {...{ en, duration, running }} />
        ) : !stageReady ? <BusyIcon /> : <Folia
          s={state}
          theme={theme}
          coverColor=""
          time={start}
          duration={duration}
          preview={false}
          studio
          onPreviewFallback={setFallback}
          clock={clock}
        />}
      </div>
      <div className="fx-sample" data-running={running}>
        <button
          className="fx-play"
          disabled={pending || plain}
          aria-label={action}
          data-tip={action}
          onClick={togglePreview}
        >
          <PlaybackToggleIcon playing={running} size={17} />
        </button>
        <span ref={titleHint}>{title}</span>
        <small>{plain ? action : pending ? (en ? 'Loading lyrics…' : '正在加载歌词…') : followPlayer && running ? (en ? 'In sync' : '跟随播放') :
          running ? (en ? 'Live preview' : '实时预览') : en ? 'Paused' : '已暂停'}</small>
      </div>
    </div>
  )
}

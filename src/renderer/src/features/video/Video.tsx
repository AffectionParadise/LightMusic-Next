import type { Shared } from '../../lib/appContract'
import type { VideoPip } from './useVideoPip'
import { type CSSProperties, type Ref, type ReactNode, useRef, useState, useEffect, useLayoutEffect, useImperativeHandle } from 'react'
import { media } from '../../audio/audio'
import { active, trackByline } from '../../../../shared/model'
import { biliQualityNote } from '../../../../shared/bili'
import { blockedShortcut, editingShortcut, chord } from '../../../../shared/keys'
import { Btn } from '../../ui/Btn'
import { Icon, Segments } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { useOverflowHint } from '../../ui/Tooltip'
import { LoaderCircle } from 'lucide-react'
import { VideoStats } from './VideoStats'
import { CaptionOverlay } from '../player/CaptionOverlay'
import { Tracks } from '../tracks/Tracks'
import { settingHelp } from '../settings/settingHelp'
import { videoLimits } from '../../../../shared/sources'

const qualityLabels = videoLimits.map(v => v === 2160 ? '4K' : v === 1440 ? '2K' : v + 'p')

export type VideoControls = {
  toggleFit: () => void
  toggleStats: () => void
  picture: () => Promise<void>
}
type Props = Shared & {
  floating: VideoPip
  collapse: () => void
  controls?: Ref<VideoControls>
  time: number
  credits: ReactNode
  actions: ReactNode
  progress: ReactNode
  transport: ReactNode
  options: ReactNode
}

export function Video({
  floating,
  collapse,
  controls,
  s,
  en,
  send,
  set,
  open,
  time,
  actions,
  credits,
  progress,
  transport,
  options
}: Props) {
  const box = useRef<HTMLDivElement>(null)
  const timer = useRef(0),
    clickTimer = useRef(0)
  const { crop, toggleCrop } = floating
  const [asleep, sleep] = useState(false)
  const [waiting, wait] = useState(false)
  const [fullscreen, wide] = useState(false)
  const [nativePip, mini] = useState(false)
  const pip = nativePip || !!floating.host
  const [dimensions, size] = useState<[number,number]>([0,0])
  const [error, report] = useState('')
  const [stats, showStats] = useState(false)
  const [compact, compactControls] = useState(false)
  useLayoutEffect(() => {
    const video = box.current!
    const header = video.querySelector<HTMLElement>('.video-top')!
    const footer = video.querySelector<HTMLElement>('.videoActions')!
    // 控制栏会随音轨加载、缩放和全屏切换重新换行。用同一帧的实际边界给字幕和统计面板留位。
    const measure = () => {
      const frame = video.getBoundingClientRect()
      compactControls(frame.width < 600 || frame.height < 320)
      video.style.setProperty('--caption-top', header.getBoundingClientRect().bottom - frame.top + 'px')
      video.style.setProperty('--caption-bottom', frame.bottom - footer.getBoundingClientRect().top + 'px')
    }
    measure()
    const observer = new ResizeObserver(measure)
    for (const el of [video, header, footer]) observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const firstFrame = useRef<number | undefined>(undefined)
  const stalled = useRef(0)
  useEffect(() => {
    firstFrame.current = undefined
    stalled.current = 0
    showStats(false)
    const start = performance.now()
    const source = media
    const handle = source.requestVideoFrameCallback((now) => {
      firstFrame.current = Math.round(now - start)
    })
    const starved = () => {
      if (!source.seeking && !source.paused) stalled.current++
    }
    source.addEventListener('waiting', starved)
    return () => {
      source.cancelVideoFrameCallback(handle)
      source.removeEventListener('waiting', starved)
    }
  }, [s.session])
  const t = active(s)
  const p = s.prefs
  const [width,height] = dimensions
  const delivery=t?.source==='BI'?s.biliDelivery:undefined
  const note=delivery?biliQualityNote(delivery,p.mvQuality,width,height,en):''
  const resolution=height ? (delivery ? width+' × '+height : height+'p') : ''
  const cn = (a: string, b: string) => (en ? b : a)

  function reveal() {
    clearTimeout(timer.current)
    sleep(false)
  }
  function wake() {
    reveal()
    if (stats || !s.playing || !p.videoHideMs) return
    timer.current = window.setTimeout(() => {
      if (!media.paused && !media.seeking && media.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA)
        sleep(true)
    }, p.videoHideMs)
  }
  useEffect(() => {
    const source = media
    const el = box.current!
    el.prepend(source)
    const refresh = () => {
      wide(document.fullscreenElement === el)
      mini(document.pictureInPictureElement === source)
      size([source.videoWidth,source.videoHeight])
    }
    refresh()
    document.addEventListener('fullscreenchange', refresh)
    const events = ['resize', 'loadedmetadata', 'emptied', 'enterpictureinpicture', 'leavepictureinpicture']
    for (const event of events) source.addEventListener(event, refresh)
    return () => {
      for (const event of events) source.removeEventListener(event, refresh)
      document.removeEventListener('fullscreenchange', refresh)
      source.remove()
    }
  }, [])
  useEffect(() => {
    const source = media
    clearTimeout(clickTimer.current)
    const buffering = () => {
      reveal()
      wait(!source.paused && !source.ended && !source.error)
    }
    const ready = () => {
      wait(false)
      wake()
    }
    const stops = ['waiting', 'seeking', 'pause', 'emptied', 'error']
    const starts = ['playing', 'canplay', 'seeked']
    for (const event of stops) source.addEventListener(event, buffering)
    for (const event of starts) source.addEventListener(event, ready)
    if (s.playing && source.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) buffering()
    else ready()
    return () => {
      clearTimeout(timer.current)
      clearTimeout(clickTimer.current)
      for (const event of stops) source.removeEventListener(event, buffering)
      for (const event of starts) source.removeEventListener(event, ready)
    }
  }, [s.playing, s.session, p.videoHideMs, stats])
  useEffect(() => {
    if (!error) return
    const id = setTimeout(() => report(''), 2400)
    return () => clearTimeout(id)
  }, [error])
  async function toggleFullscreen() {
    try {
      if (floating.host) floating.close()
      if (document.pictureInPictureElement) await document.exitPictureInPicture()
      if (document.fullscreenElement) await document.exitFullscreen()
      else await box.current?.requestFullscreen()
      wake()
    } catch {
      report(cn('暂时无法切换全屏', 'Fullscreen unavailable'))
    }
  }
  function toggleFit() {
    wake()
    toggleCrop()
  }
  useEffect(() => {
    if (stats) box.current?.querySelector<HTMLButtonElement>('.video-stats button')?.focus({ preventScroll: true })
  }, [stats])
  function closeStats() {
    showStats(false)
    box.current?.querySelector<HTMLButtonElement>('.video-stats-trigger')?.focus({ preventScroll: true })
  }
  function toggleStats() {
    reveal()
    if (stats) closeStats()
    else showStats(true)
  }
  useImperativeHandle(controls, () => ({ toggleFit, toggleStats, picture }))
  async function picture() {
    try {
      showStats(false)
      clearTimeout(clickTimer.current)
      await floating.toggle()
    } catch {
      report(cn('暂时无法使用画中画', 'Picture in picture unavailable'))
    }
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        blockedShortcut(e) ||
        editingShortcut(e) ||
        e.repeat ||
        box.current?.closest('[inert]')
      )
        return
      if (p.shortcutsOn && p.keyFull && chord(e) === p.keyFull) {
        e.preventDefault()
        void toggleFullscreen()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [p.keyFull, p.shortcutsOn, p.videoHideMs, s.playing, floating.host])
  const by = trackByline(t)
  const titleHint = useOverflowHint(t?.title || '')
  const detail = [resolution, note].filter(Boolean).join(' · ')
  const detailHint = useOverflowHint(detail)
  const quality = videoLimits.indexOf(p.mvQuality)
  return (
    <div
      ref={box}
      style={{ '--caption-offset': (s.tools?.notes.safeArea || 0) + '%' } as CSSProperties}
      className={'video' + (crop ? ' crop' : '') + (asleep && !pip ? ' sleep' : '') +
        (pip ? ' pip-away' : '') + (floating.closing ? ' pip-return' : '')}
      role="region"
      aria-label={cn('视频播放器', 'Video player')}
      onPointerMove={wake}
      onPointerDown={wake}
      onFocus={wake}
      onKeyDown={(e) => {
        wake()
        if (!e.ctrlKey && !e.metaKey && !e.altKey &&
          (e.target as Element).matches('.subtitle[tabindex], .cue-plane[tabindex], .video-stats dl, .video-fields') &&
          /^(Arrow(Up|Down|Left|Right)|Home|End|Page(Up|Down))$/.test(e.key))
          e.stopPropagation()
      }}
      onClick={(e) => {
        if (e.target !== media) return
        clearTimeout(clickTimer.current)
        if (e.detail === 1) clickTimer.current = window.setTimeout(() => send({ type: 'toggle' }), 230)
      }}
      onDoubleClick={(e) => {
        if (e.target !== media) return
        clearTimeout(clickTimer.current)
        void toggleFullscreen()
      }}
    >
      <div className="video-top video-chrome">
        {!p.videoOnly && (
          <>
            {t.cover && (
              <img
                alt=""
                src={t.cover}
                onError={(e) => {
                  e.currentTarget.hidden = true
                }}
                key={t.cover}
              />
            )}
            <div className="video-title">
              <strong ref={titleHint} dir="auto">{t.title}</strong>
              <div>
                {by && <span>{credits}</span>}
                {resolution && <small ref={detailHint}>{detail}</small>}
              </div>
            </div>
          </>
        )}
        <div className="grow" />
        <div className="video-track-actions">{actions}</div>
        <Btn
          title={cn('视频专注模式', 'Focus on video')}
          pressed={p.videoFocus}
          cls={p.videoFocus ? 'on' : ''}
          click={() => set({ videoFocus: !p.videoFocus })}
        >
          <Icon name="videoFocus" />
        </Btn>
        <Btn
          title={cn('播放统计与循环', 'Playback statistics and repeat')}
          pressed={stats}
          cls={stats ? 'video-stats-trigger on' : 'video-stats-trigger'}
          click={toggleStats}
        >
          <Icon name="videoStats" />
        </Btn>
        <Btn
          title={cn('关闭视频', 'Close video')}
          cls="video-close"
          click={() => send({ type: 'closeVideo' })}
        >
          <Icon name="close" />
        </Btn>
      </div>
      <Reveal mode="overlay" className="video-notice">
        {waiting && !pip && (
          <LoaderCircle className="video-wait" role="status" aria-label={cn('缓冲中', 'Buffering')} />
        )}
      </Reveal>
      <Reveal mode="overlay" className="video-notice">
        {error && <div className="video-status" role="status">{error}</div>}
      </Reveal>
      {pip && !stats && (
        <div className="pip-away-panel">
          <Icon name="enterPip" size={36} />
          <strong role="status">{cn('画中画已开启', 'Picture in picture is on')}</strong>
          <div>
            <button className="pill primary" onClick={() => void picture()}>
              <Icon name="exitPip" size={16} />{cn('返回播放器', 'Back to player')}
            </button>
            {floating.host && (
              <button className="pill" onClick={collapse}>
                <Icon name="hideDetails" size={16} />{cn('收起播放页', 'Collapse player')}
              </button>
            )}
          </div>
        </div>
      )}
      <Reveal mode="overlay" className="video-inspector">
        {stats && (
          <VideoStats
            {...{ s, en, set }}
            close={closeStats}
            first={firstFrame}
            stalls={stalled}
          />
        )}
      </Reveal>
      {!pip && <CaptionOverlay s={s} time={time} />}
      <div className="videoActions video-chrome">
        {progress}
        <div className="movie-controls">
          <div className="movie-transport">{transport}</div>
          <div className="movie-settings">
            {options}
            <Tracks s={s} send={send} compact={compact} quality={t.source ? qualityLabels[quality] : undefined}>
              {t.source && (
                <div
                  className="movie-quality"
                  data-tip={cn('画质上限', 'Resolution limit') + ' · ' + settingHelp('mvQuality', en)}
                >
                  <Segments
                    label={cn('MV 画质', 'MV quality')}
                    items={qualityLabels}
                    value={quality}
                    change={(index) => set({ mvQuality: videoLimits[index] })}
                  />
                </div>
              )}
            </Tracks>
            <Btn
              title={cn('加载字幕', 'Load subtitles')}
              cls={s.tools?.captionLabels.length ? 'on' : ''}
              click={() => send({ type: 'subtitle', id: t.id })}
            >
              <Icon name="loadCaption" />
            </Btn>
            <Btn title={cn('播放工具', 'Playback tools')} click={() => open('playbackTools')}>
              <Icon name="playbackTools" />
            </Btn>
            <Btn
              title={crop ? cn('完整显示', 'Fit video') : cn('裁剪填满', 'Fill frame')}
              click={toggleFit}
            >
              {crop ? <Icon name="fitFrame" /> : <Icon name="videoFit" />}
            </Btn>
            <Btn
              title={pip ? cn('退出画中画', 'Exit picture in picture') : cn('画中画', 'Picture in picture')}
              cls={'video-pip-trigger' + (pip ? ' on' : '')}
              pressed={pip}
              click={() => void picture()}
            >
              {pip ? <Icon name="exitPip" /> : <Icon name="enterPip" />}
            </Btn>
            <Btn
              title={fullscreen ? cn('退出全屏', 'Exit fullscreen') : cn('全屏', 'Fullscreen')}
              click={() => void toggleFullscreen()}
            >
              {fullscreen ? <Icon name="videoShrink" /> : <Icon name="videoExpand" />}
            </Btn>
          </div>
        </div>
      </div>
    </div>
  )
}

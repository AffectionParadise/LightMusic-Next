import { Reveal } from '../../ui/Disclosure'
import { engine } from '../../audio/dsp'
import { streamInfo } from './movie'
import { settingHelp } from '../settings/settingHelp'
import { biliLevel, biliQualityNote } from '../../../../shared/bili'
import { videoLimits } from '../../../../shared/sources'
import { useEffect, useRef, useState, useImperativeHandle, type ReactNode, type Ref } from 'react'
import { CaptionOverlay } from '../player/PlaybackTools'
import { Icon, Segments } from '../../ui/Controls'
import { LoaderCircle } from 'lucide-react'
import { sourceName } from '../../../../shared/catalogue'
import { active, duration, trackByline } from '../../../../shared/model'
import { chord, blockedShortcut, editingShortcut } from '../../../../shared/keys'
import { media } from '../../audio/audio'
import { Tracks } from '../tracks/Tracks'
import { Btn } from '../../ui/Btn'
import type { Shared } from '../../lib/appContract'
import type { VideoPip } from './PictureWindow'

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
  const firstFrame = useRef<number | undefined>(undefined)
  const stalled = useRef(0)
  useEffect(() => {
    firstFrame.current = undefined
    stalled.current = 0
    showStats(false)
    const start = performance.now()
    const handle = media.requestVideoFrameCallback((now) => {
      firstFrame.current = Math.round(now - start)
    })
    const starved = () => {
      if (!media.seeking && !media.paused) stalled.current++
    }
    media.addEventListener('waiting', starved)
    return () => {
      media.cancelVideoFrameCallback(handle)
      media.removeEventListener('waiting', starved)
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
    const el = box.current!
    el.prepend(media)
    const refresh = () => {
      wide(document.fullscreenElement === el)
      mini(document.pictureInPictureElement === media)
      size([media.videoWidth,media.videoHeight])
    }
    refresh()
    document.addEventListener('fullscreenchange', refresh)
    const events = ['resize', 'loadedmetadata', 'emptied', 'enterpictureinpicture', 'leavepictureinpicture']
    for (const event of events) media.addEventListener(event, refresh)
    return () => {
      for (const event of events) media.removeEventListener(event, refresh)
      document.removeEventListener('fullscreenchange', refresh)
      media.remove()
    }
  }, [])
  useEffect(() => {
    clearTimeout(clickTimer.current)
    const buffering = () => {
      reveal()
      wait(!media.paused && !media.ended && !media.error)
    }
    const ready = () => {
      wait(false)
      wake()
    }
    const stops = ['waiting', 'seeking', 'pause', 'emptied', 'error']
    const starts = ['playing', 'canplay', 'seeked']
    for (const event of stops) media.addEventListener(event, buffering)
    for (const event of starts) media.addEventListener(event, ready)
    if (s.playing && media.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) buffering()
    else ready()
    return () => {
      clearTimeout(timer.current)
      clearTimeout(clickTimer.current)
      for (const event of stops) media.removeEventListener(event, buffering)
      for (const event of starts) media.removeEventListener(event, ready)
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
  return (
    <div
      ref={box}
      className={'video' + (crop ? ' crop' : '') + (asleep && !pip ? ' sleep' : '') +
        (pip ? ' pip-away' : '') + (floating.closing ? ' pip-return' : '')}
      role="region"
      aria-label={cn('视频播放器', 'Video player')}
      onPointerMove={wake}
      onPointerDown={wake}
      onFocus={wake}
      onKeyDown={wake}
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
              <strong data-tip={t.title}>{t.title}</strong>
              <div>
                {by && <span>{credits}</span>}
                {resolution && <small data-tip={note || undefined}>{[resolution,note].filter(Boolean).join(' · ')}</small>}
              </div>
            </div>
          </>
        )}
        <div className="grow" />
        <div className="movie-actions">{actions}</div>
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
            <Tracks s={s} send={send} />
            {t.source && (
              <div
                className="movie-quality"
                data-tip={cn('画质上限', 'Resolution limit') + ' · ' + settingHelp('mvQuality', en)}
              >
                <Segments
                  label={cn('MV 画质', 'MV quality')}
                  items={videoLimits.map((v) => (v === 2160 ? '4K' : v === 1440 ? '2K' : v + 'p'))}
                  value={videoLimits.indexOf(p.mvQuality)}
                  change={(index) => set({ mvQuality: videoLimits[index] })}
                />
              </div>
            )}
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

function VideoStats({
  s,
  en,
  set,
  first,
  stalls,
  close
}: Pick<Shared, 's' | 'en' | 'set'> & {
  first: { current: number | undefined }
  stalls: { current: number }
  close: () => void
}) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const [, tick] = useState(0)
  const [fps, measure] = useState<number>()
  useEffect(() => {
    let origin: { time: number; frames: number } | undefined
    let handle = 0
    const frame: VideoFrameRequestCallback = (now, meta) => {
      if (!media.paused && !media.seeking) {
        if (!origin) origin = { time: now, frames: meta.presentedFrames }
        if (now - origin.time >= 800) {
          const rate = ((meta.presentedFrames - origin.frames) * 1000) / (now - origin.time)
          measure(rate > 0 ? rate : undefined)
          origin = { time: now, frames: meta.presentedFrames }
        }
      }
      handle = media.requestVideoFrameCallback(frame)
    }
    const reset = () => {
      origin = undefined
      measure(undefined)
    }
    const events = ['pause', 'waiting', 'seeking', 'emptied']
    for (const type of events) media.addEventListener(type, reset)
    handle = media.requestVideoFrameCallback(frame)
    const id = setInterval(() => tick((v) => v + 1), 500)
    return () => {
      clearInterval(id)
      media.cancelVideoFrameCallback(handle)
      for (const type of events) media.removeEventListener(type, reset)
    }
  }, [s.session])
  const quality = media.getVideoPlaybackQuality()
  const hls = streamInfo(media)
  const level = hls?.levels[hls.currentLevel]
  const track = active(s)
  const delivery=track?.source==='BI'?s.biliDelivery:undefined
  const qualityNote=delivery?biliQualityNote(delivery,s.prefs.mvQuality,media.videoWidth,media.videoHeight,en):''
  const modes = ['stop', 'repeat', 'next']
  let ahead = 0
  for (let i = 0; i < media.buffered.length; i++) {
    if (media.buffered.start(i) <= media.currentTime && media.currentTime < media.buffered.end(i))
      ahead = media.buffered.end(i) - media.currentTime
  }
  const tracks = Array.from(
    (
      media as HTMLVideoElement & {
        audioTracks?: ArrayLike<{ enabled: boolean; language: string; label: string }>
      }
    ).audioTracks ?? []
  )
  const audio = hls?.audioTracks[hls.audioTrack] ?? tracks.find((a) => a.enabled)
  const captions =
    s.tools?.captionLabels[s.tools.primary] ||
    hls?.subtitleTracks[hls.subtitleTrack]?.name ||
    Array.from(media.textTracks).find((v) => v.mode === 'showing')?.label
  const stage = media.error
    ? [
        cn('媒体异常', 'Media error'),
        cn('请求中断', 'Aborted'),
        cn('网络传输', 'Network'),
        cn('解码', 'Decode'),
        cn('地址或格式', 'URL or format')
      ][media.error.code]
    : s.error ||
      (media.seeking
        ? cn('定位中', 'Seeking')
        : media.readyState < 1
          ? cn('读取元数据', 'Loading metadata')
          : media.readyState < 3 && s.playing
            ? cn('缓冲中', 'Buffering')
            : media.paused
              ? cn('暂停', 'Paused')
              : cn('播放中', 'Playing'))
  const rows = [
    [
      cn('来源', 'Source'),
      track?.source && /^[A-Z]{2}$/.test(track.source) ? sourceName(track.source) : cn('本地', 'Local')
    ],
    [cn('播放管线', 'Pipeline'), delivery?.transport === 'DASH' ? 'DASH · MediaSource' : hls ? 'HLS · MediaSource' : 'HTMLVideoElement'],
    [
      cn('输出偏好', 'Output preference'),
      s.prefs.output === 'browser'
        ? cn('浏览器', 'Browser')
        : s.prefs.output === 'exclusive'
          ? cn('WASAPI 独占', 'WASAPI exclusive')
          : cn('WASAPI 共享', 'WASAPI shared')
    ],
    [cn('当前阶段', 'Stage'), stage],
    [cn('引擎重试', 'Engine retries'), String(engine.attempt)],
    [cn('画质上限', 'Resolution limit'), active(s)?.source ? s.prefs.mvQuality + 'p' : '—'],
    ...(delivery ? [
      [cn('请求档位','Requested tier'),biliLevel(delivery.requested)],
      [cn('返回档位','Returned tier'),delivery.returned?biliLevel(delivery.returned):'—'],
      [delivery.transport === 'DASH' ? cn('DASH 可选档位','DASH tiers') : cn('MP4 可选档位','MP4 tiers'),[...new Set(delivery.available.map(biliLevel))].join(' / ') || '—'],
      [cn('片源尺寸','Source size'),delivery.sourceSize?.join(' × ') || '—'],
      ...(qualityNote?[[cn('画质说明','Quality note'),qualityNote]]:[])
    ]:[]),
    [cn('时长', 'Duration'), duration(media.duration)],
    [
      cn('视频编码', 'Video codec'),
      level?.videoCodec && /^[a-z0-9. -]{1,48}$/i.test(level.videoCodec) ? level.videoCodec : '—'
    ],
    [
      cn('源帧率', 'Source frame rate'),
      level?.frameRate && level.frameRate > 0 ? level.frameRate + ' fps' : '—'
    ],
    [cn('实际绘制帧率', 'Presented frames'), fps && !media.paused ? fps.toFixed(1) + ' fps' : '—'],
    [cn('实际尺寸', 'Decoded size'), media.videoWidth ? media.videoWidth + ' × ' + media.videoHeight : '—'],
    [
      cn('进入画面到首帧', 'View to first frame'),
      first.current === undefined ? '—' : first.current + ' ms'
    ],
    [cn('丢帧 / 总帧', 'Dropped / total'), quality.droppedVideoFrames + ' / ' + quality.totalVideoFrames],
    [cn('前向缓冲', 'Buffered ahead'), ahead.toFixed(1) + ' s'],
    [cn('缓冲次数', 'Buffering events'), String(stalls.current)],
    [cn('音轨数量', 'Audio tracks'), String(hls?.audioTracks.length || tracks.length || '—')],
    [
      cn('音轨', 'Audio'),
      (audio && ('label' in audio ? audio.label || audio.language : audio.name || audio.lang)) ||
        cn('默认', 'Default')
    ],
    [cn('字幕', 'Captions'), captions || '—']
  ]
  return (
    <section
      className="video-stats"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          close()
        }
      }}
    >
      <div className="row">
        <strong>{cn('播放统计', 'Playback statistics')}</strong>
        <span className="grow" />
        <Btn title={cn('关闭统计', 'Close statistics')} click={close}>
          <Icon name="close" />
        </Btn>
      </div>
      <dl>
        {rows.map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <Segments
        label={cn('视频播放模式', 'Video playback mode')}
        items={[cn('停止', 'Stop'), cn('单条循环', 'Repeat'), cn('连续观看', 'Next')]}
        keys={modes}
        value={modes.indexOf(s.prefs.videoMode)}
        change={(i) => set({ videoMode: modes[i] })}
      />
    </section>
  )
}

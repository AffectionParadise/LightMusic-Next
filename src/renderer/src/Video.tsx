import { settingHelp } from './settingHelp'
import { videoHeights } from '../../shared/sources'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Captions, Crop, LoaderCircle, Maximize, Minimize, PictureInPicture2, Scan, X } from 'lucide-react'
import { active, trackByline } from '../../shared/model'
import { chord } from '../../shared/keys'
import { media } from './audio'
import { Tracks } from './Tracks'
import { Btn, type Shared } from './App'

type Props = Shared & {
  time: number
  actions: ReactNode
  progress: ReactNode
  transport: ReactNode
  options: ReactNode
}

export function Video({ s, en, send, set, time, actions, progress, transport, options }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const timer = useRef(0),
    clickTimer = useRef(0)
  const [crop, fit] = useState(false)
  const [asleep, sleep] = useState(false)
  const [waiting, wait] = useState(false)
  const [fullscreen, wide] = useState(false)
  const [pip, mini] = useState(false)
  const [resolution, size] = useState('')
  const [error, report] = useState('')
  const t = active(s)
  const p = s.prefs
  const cn = (a: string, b: string) => (en ? b : a)
  const now = time + p.subtitleOffset
  const cue = s.cues.find((c) => c.start <= now && c.end > now)

  function reveal() {
    clearTimeout(timer.current)
    sleep(false)
  }
  function wake() {
    reveal()
    if (!s.playing || !p.videoHideMs) return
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
      size(media.videoHeight ? media.videoHeight + 'p' : '')
    }
    refresh()
    document.addEventListener('fullscreenchange', refresh)
    const events = ['resize', 'enterpictureinpicture', 'leavepictureinpicture']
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
  }, [s.playing, s.session, p.videoHideMs])
  useEffect(() => {
    if (!error) return
    const id = setTimeout(() => report(''), 2400)
    return () => clearTimeout(id)
  }, [error])
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await box.current?.requestFullscreen()
      wake()
    } catch {
      report(cn('暂时无法切换全屏', 'Fullscreen unavailable'))
    }
  }
  async function picture() {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture()
      else await media.requestPictureInPicture()
    } catch {
      report(cn('暂时无法使用画中画', 'Picture in picture unavailable'))
    }
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.repeat ||
        box.current?.closest('[inert]') ||
        (e.target as Element).closest('input:not([type=range]),select,textarea,.popup-menu')
      )
        return
      if (p.shortcutsOn && chord(e) === p.keyFull) {
        e.preventDefault()
        void toggleFullscreen()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [p.keyFull, p.shortcutsOn, p.videoHideMs, s.playing])
  const by = trackByline(t)
  return (
    <div
      ref={box}
      className={'video' + (crop ? ' crop' : '') + (asleep ? ' sleep' : '')}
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
              <strong title={t.title}>{t.title}</strong>
              <div>
                {by && <span>{by}</span>}
                {resolution && <small>{resolution}</small>}
              </div>
            </div>
          </>
        )}
        <div className="grow" />
        <div className="movie-actions">{actions}</div>
        <Btn
          title={cn('关闭视频', 'Close video')}
          cls="video-close"
          click={() => send({ type: 'closeVideo' })}
        >
          <X />
        </Btn>
      </div>
      {waiting && (
        <LoaderCircle className="video-wait" role="status" aria-label={cn('缓冲中', 'Buffering')} />
      )}
      {(error || pip) && (
        <div className="video-status" role="status">
          {error || cn('正在使用画中画播放', 'Playing in picture in picture')}
        </div>
      )}
      {cue && (
        <div className="subtitle" style={{ fontSize: p.subtitleSize }}>
          <span>{cue.text}</span>
        </div>
      )}
      <div className="videoActions video-chrome">
        {progress}
        <div className="movie-controls">
          <div className="movie-transport">{transport}</div>
          <div className="movie-settings">
            {options}
            <Tracks />
            {t.source && (
              <select
                aria-label="MV quality"
                title={cn('画质上限', 'Resolution limit') + ' · ' + settingHelp('mvQuality', en)}
                value={p.mvQuality}
                onChange={(e) => set({ mvQuality: +e.target.value })}
              >
                {videoHeights.map((v) => (
                  <option key={v} value={v}>
                    {v === 1440 ? '2K (1440p)' : v + 'p'}
                  </option>
                ))}
              </select>
            )}
            <Btn
              title={cn('加载字幕', 'Load subtitles')}
              cls={s.cues.length ? 'on' : ''}
              click={() => send({ type: 'subtitle', id: t.id })}
            >
              <Captions />
            </Btn>
            <Btn
              title={crop ? cn('完整显示', 'Fit video') : cn('裁剪填满', 'Fill frame')}
              click={() => fit(!crop)}
            >
              {crop ? <Scan /> : <Crop />}
            </Btn>
            {document.pictureInPictureEnabled && (
              <Btn
                title={
                  pip ? cn('退出画中画', 'Exit picture in picture') : cn('画中画', 'Picture in picture')
                }
                click={() => void picture()}
              >
                <PictureInPicture2 />
              </Btn>
            )}
            <Btn
              title={fullscreen ? cn('退出全屏', 'Exit fullscreen') : cn('全屏', 'Fullscreen')}
              click={() => void toggleFullscreen()}
            >
              {fullscreen ? <Minimize /> : <Maximize />}
            </Btn>
          </div>
        </div>
      </div>
    </div>
  )
}

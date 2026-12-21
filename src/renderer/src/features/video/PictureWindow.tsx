import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { LoaderCircle } from 'lucide-react'
import { active, trackByline } from '../../../../shared/model'
import { Btn, type Shared } from '../../App'
import { media } from '../../audio/audio'
import { Icon, PlaybackToggleIcon } from '../../ui/Controls'
import { Progress } from '../../ui/Progress'
import { rangeStyle } from '../../ui/Inputs'
import { Hints } from '../../ui/Tooltip'
import { CaptionOverlay } from '../player/PlaybackTools'
import './pictureWindow.css'

function copyStyles(target: Document) {
  target.documentElement.style.cssText = document.documentElement.style.cssText
  for (const node of document.head.querySelectorAll('style,link[rel="stylesheet"]')) {
    const copy = node.cloneNode(true) as HTMLElement
    if (node instanceof HTMLLinkElement) copy.setAttribute('href', node.href)
    target.head.appendChild(copy)
  }
}

export function useVideoPip(session: number | undefined, returnToVideo: () => void) {
  const [host, setHost] = useState<Window | null>(null)
  const [crop, fill] = useState(false)
  const current = useRef<Window | null>(null)
  const opening = useRef(false)
  const latest = useRef(session)
  useLayoutEffect(() => {
    latest.current = session
    if (session === undefined) {
      close()
      fill(false)
    }
  }, [session])
  useEffect(() => () => {
    latest.current = undefined
    current.current?.close()
  }, [])

  function close() {
    const win = current.current
    if (!win) return
    current.current = null
    setHost(null)
    if (!win.closed) win.close()
  }
  function restore() {
    close()
    returnToVideo()
    requestAnimationFrame(() => {
      const button = document.querySelector<HTMLButtonElement>('.video-pip-trigger')
      if (button && !button.closest('[inert]')) button.focus({ preventScroll: true })
    })
  }
  async function toggle() {
    if (opening.current || session === undefined) return
    if (current.current) return restore()
    if (document.pictureInPictureElement) return document.exitPictureInPicture()
    opening.current = true
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      const id = crypto.randomUUID()
      const aspect = media.videoWidth && media.videoHeight ? media.videoWidth / media.videoHeight : 16 / 9
      const error = await window.light.send({ type: 'videoPip', action: 'prepare', session, id, aspect })
      if (session !== latest.current) return
      if (error) throw Error(error)
      const win = window.open('about:blank', id)
      if (!win || win.closed) {
        if (!document.pictureInPictureEnabled) throw Error('Unavailable')
        await media.requestPictureInPicture()
        return
      }
      current.current = win
      win.addEventListener('pagehide', () => {
        if (current.current !== win) return
        current.current = null
        setHost(null)
      }, { once: true })
      copyStyles(win.document)
      setHost(win)
    } catch (error) {
      close()
      throw error
    } finally {
      opening.current = false
    }
  }
  return { host, close, restore, toggle, crop, toggleCrop: () => fill(value => !value) }
}

export type VideoPip = ReturnType<typeof useVideoPip>

type Props = Shared & {
  pip: VideoPip
  time: number
  total: number
  style: CSSProperties
  reduce: boolean
}

export function PictureWindow(props: Props) {
  const win = props.pip.host
  if (!win || win.closed) return null
  return createPortal(<PicturePlayer {...props} win={win} />, win.document.body)
}

// Only the source element decodes, handles audio and owns the playhead. Paint
// presented frames directly into the small surface, with no pixel readback.
function useSurface(win: Window, session: number, crop: boolean) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [waiting, setWaiting] = useState(false)
  useLayoutEffect(() => {
    const source = media
    const view = canvas.current!
    const context = view.getContext('2d', { alpha: false })
    if (!context) return
    let handle = 0
    let live = true
    const draw = () => {
      const w = source.videoWidth, h = source.videoHeight
      if (!w || !h || source.readyState < 2) return
      const scale = (crop ? Math.max : Math.min)(view.width / w, view.height / h)
      const width = w * scale, height = h * scale
      context.fillStyle = '#07090d'
      context.fillRect(0, 0, view.width, view.height)
      context.drawImage(source, (view.width - width) / 2, (view.height - height) / 2, width, height)
    }
    const frame = () => {
      if (!live) return
      draw()
      handle = source.requestVideoFrameCallback(frame)
    }
    const resize = () => {
      const density = Math.min(2, win.devicePixelRatio)
      view.width = Math.round(view.clientWidth * density)
      view.height = Math.round(view.clientHeight * density)
      draw()
    }
    const refresh = () => {
      setWaiting(!source.error && (source.seeking || (!source.paused && source.readyState < 3)))
      if (source.readyState < 2) context.clearRect(0, 0, view.width, view.height)
      else draw()
    }
    const events = ['pause', 'loadeddata', 'emptied', 'error', 'seeked', 'seeking', 'playing', 'canplay', 'waiting']
    for (const event of events) source.addEventListener(event, refresh)
    win.addEventListener('resize', resize)
    resize()
    refresh()
    handle = source.requestVideoFrameCallback(frame)
    return () => {
      live = false
      source.cancelVideoFrameCallback(handle)
      win.removeEventListener('resize', resize)
      for (const event of events) source.removeEventListener(event, refresh)
    }
  }, [session, crop, win])
  return { canvas, waiting }
}

// Native TextTrack cues are painted by the browser after the video frame.
// Mirror only the text of the selected track. Never change its mode or inject markup.
function useEmbeddedCaptions(session: number) {
  const [cue, show] = useState<string>()
  useEffect(() => {
    const tracks = media.textTracks
    let current: TextTrack | undefined
    const update = () => {
      if (!current) return show(undefined)
      show(Array.from(current.activeCues ?? []).flatMap(c =>
        c instanceof VTTCue ? [c.getCueAsHTML().textContent || ''] : []
      ).join('\n'))
    }
    const select = () => {
      current?.removeEventListener('cuechange', update)
      current = Array.from(tracks).find(t => t.mode === 'showing' && ['subtitles', 'captions'].includes(t.kind))
      current?.addEventListener('cuechange', update)
      update()
    }
    const events = ['addtrack', 'removetrack', 'change']
    for (const event of events) tracks.addEventListener(event, select)
    select()
    return () => {
      current?.removeEventListener('cuechange', update)
      for (const event of events) tracks.removeEventListener(event, select)
    }
  }, [session])
  return cue
}

function PicturePlayer({ win, pip, s, en, set, send, time, total, style, reduce }: Props & { win: Window }) {
  const p = s.prefs
  const track = active(s)!
  const { crop, toggleCrop } = pip
  const [captions, showCaptions] = useState(true)
  const embedded = useEmbeddedCaptions(s.session)
  const external = !!s.tools?.captionLabels.length
  const [asleep, sleep] = useState(false)
  const [drag, dragTo] = useState<{ session: number; time: number } | null>(null)
  const idle = useRef(0)
  const click = useRef(0)
  const { canvas, waiting } = useSurface(win, s.session, crop)
  const tr = (zh: string, english: string) => en ? english : zh
  const volume = p.separateVideoVolume ? 'videoVolume' : 'volume'
  const adjust = (value: number) => set({ [volume]: Math.min(1, Math.max(0, value)), mute: false })
  const mute = () => set({ mute: !p.mute })
  const toggle = () => send({ type: 'toggle' })
  const seek = (direction: number) => {
    if (total > 0) send({
      type: 'seek',
      session: s.session,
      time: Math.min(total, Math.max(0, media.currentTime + direction * p.videoSeek))
    })
  }

  function wake() {
    win.clearTimeout(idle.current)
    sleep(false)
    if (s.playing && p.videoHideMs && !waiting && !drag) {
      idle.current = win.setTimeout(() => sleep(true), p.videoHideMs)
    }
  }
  useEffect(() => {
    win.document.title = track.title + ' · LightMusic'
    win.document.documentElement.lang = en ? 'en' : 'zh-CN'
  }, [win, track.title, en])
  useLayoutEffect(() => {
    const frame = win.requestAnimationFrame(() => {
      void window.light.send({ type: 'videoPip', action: 'show', session: s.session }).then(error => {
        if (error && !win.closed) win.close()
      }, () => win.close())
    })
    return () => win.cancelAnimationFrame(frame)
  }, [win])
  useEffect(() => {
    wake()
    return () => win.clearTimeout(idle.current)
  }, [win, s.session, s.playing, p.videoHideMs, waiting, !!drag])
  const key = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return
    wake()
    const target = e.target as HTMLElement
    if (target.closest?.('input:not([type=range]),textarea,[contenteditable=true]')) return
    if (e.key === 'Escape') pip.restore()
    else if (!p.shortcutsOn) return
    else if (target.closest?.('input[type=range]') && e.key.startsWith('Arrow')) return
    else if (e.key === ' ' && !target.closest?.('button')) { if (!e.repeat) toggle() }
    else if (e.key.toLowerCase() === 'm') { if (!e.repeat) mute() }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') seek(e.key === 'ArrowRight' ? 1 : -1)
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') adjust(p[volume] + (e.key === 'ArrowUp' ? 0.05 : -0.05))
    else return
    e.preventDefault()
  })
  useEffect(() => {
    win.addEventListener('keydown', key)
    return () => win.removeEventListener('keydown', key)
  }, [win])
  useEffect(() => () => win.clearTimeout(click.current), [win, s.session])

  const by = trackByline(track)
  const muted = p.mute || !p[volume]
  return (
    <main className={'pip-player dark' + (asleep ? ' is-idle' : '') + (reduce ? ' reduce' : '')}
      style={style} aria-label={tr('视频画中画', 'Picture in picture')}
      onPointerMove={wake} onPointerDown={wake} onFocus={wake}>
      <canvas ref={canvas} aria-label={track.title}
        onClick={e => {
          win.clearTimeout(click.current)
          if (e.detail === 1) click.current = win.setTimeout(toggle, 230)
        }}
        onDoubleClick={() => {
          win.clearTimeout(click.current)
          pip.restore()
        }}
      />
      {waiting && <LoaderCircle className="video-wait" role="status" aria-label={tr('缓冲中', 'Buffering')} />}
      {s.error && <div className="pip-message" role="status">{s.error}</div>}
      {captions && (
        <div className="pip-captions video">
          {external ? <CaptionOverlay s={s} time={drag?.time ?? time} />
            : embedded && <div className="subtitle"><span dir="auto">{embedded}</span></div>}
        </div>
      )}
      <header className="pip-head pip-chrome">
        <div className="pip-heading">
          <strong dir="auto">{track.title}</strong>
          {by && !p.videoOnly && <span dir="auto">{by}</span>}
        </div>
        <Btn title={tr('返回播放器', 'Back to player')} click={pip.restore}><Icon name="exitPip" /></Btn>
        <Btn title={tr('关闭画中画', 'Close picture in picture')} click={pip.close}><Icon name="close" /></Btn>
      </header>
      <footer className="pip-foot pip-chrome">
        <Progress key={s.session} s={s} send={send} set={set} time={time} total={total} en={en}
          video liveFm={false} drag={drag} dragTo={dragTo} />
        <div className="pip-controls">
          <Btn title={tr('快退', 'Rewind') + ' ' + p.videoSeek + 's'} disabled={!total} click={() => seek(-1)}>
            <Icon name="skipBack" />
          </Btn>
          <Btn cls="pip-play" title={s.playing ? tr('暂停', 'Pause') : tr('播放', 'Play')} click={toggle}>
            <PlaybackToggleIcon playing={s.playing} />
          </Btn>
          <Btn title={tr('快进', 'Forward') + ' ' + p.videoSeek + 's'} disabled={!total} click={() => seek(1)}>
            <Icon name="skipAhead" />
          </Btn>
          <div className="grow" />
          <div className="pip-volume" onWheel={e => adjust(p[volume] - Math.sign(e.deltaY) * 0.05)}>
            <Btn title={p.mute ? tr('取消静音', 'Unmute') : tr('静音', 'Mute')} click={mute}>
              <Icon name={muted ? 'mute' : 'volume'} />
            </Btn>
            <input type="range" aria-label={tr('音量', 'Volume')} min={0} max={1} step={0.01}
              data-tip={tr('音量', 'Volume') + ' · ' + Math.round(p[volume] * 100) + '%'}
              aria-valuetext={Math.round(p[volume] * 100) + '%'} value={p[volume]} style={rangeStyle(p[volume])}
              onChange={e => adjust(e.currentTarget.valueAsNumber)} />
          </div>
          {(external || embedded !== undefined) && (
            <Btn title={captions ? tr('隐藏小窗字幕', 'Hide picture-in-picture captions') : tr('显示小窗字幕', 'Show picture-in-picture captions')}
              click={() => showCaptions(!captions)} pressed={captions}>
              <Icon name={captions ? 'pipHideCaptions' : 'pipShowCaptions'} />
            </Btn>
          )}
          <Btn title={crop ? tr('完整显示', 'Fit video') : tr('裁剪填满', 'Fill frame')}
            click={toggleCrop} pressed={crop}>
            <Icon name={crop ? 'fitFrame' : 'videoFit'} />
          </Btn>
        </div>
      </footer>
      <Hints />
    </main>
  )
}

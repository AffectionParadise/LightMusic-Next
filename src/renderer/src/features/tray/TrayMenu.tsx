import { useDialogSurface } from '../../ui/useDialogSurface'
import { Hints } from '../../ui/Tooltip'
import { Wallpaper } from 'lucide-react'
import { rangeStyle } from '../../ui/Inputs'
import { useInputModality } from '../../lib/Interactions'
import { VolumeValue } from '../../ui/ExactValue'
import { bindFont, cssFont } from '../../../../shared/registerFont'
import { fontFamily } from '../../../../shared/fonts'
import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Check, Power } from 'lucide-react'
import { brightness } from '../../../../core/palette'
import type { TrayView } from '../../../../shared/tray'
import { Icon, PlaybackToggleIcon } from '../../ui/Controls'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import './tray.css'

const send = window.light.tray

export function TrayMenu() {
  useInputModality()
  const [view, update] = useState<TrayView>()
  const [closing, close] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const off = window.light.onTray((next) => {
      close(!next)
      if (next) {
        bindFont('tray', next.uiFont || 'system')
        document.documentElement.style.setProperty(
          '--ui-type',
          cssFont(fontFamily(next.uiFont || 'system') || 'Segoe UI')
        )
        update(next)
      }
    })
    send('ready')
    return off
  }, [])
  useDialogSurface(view?.dialog)
  const visible = !!view && !closing
  useLayoutEffect(() => {
    if (visible) root.current?.querySelector<HTMLButtonElement>('.tray-play:enabled, .tray-open')?.focus()
  }, [visible])
  if (!view) return null
  const { en, track, playing, liked, locked, desktop } = view
  const cn = (zh: string, english: string) => (en ? english : zh)
  const lock = locked ? cn('解锁桌面歌词', 'Unlock lyrics') : cn('锁定桌面歌词', 'Lock lyrics')
  const reset = cn('移回桌面歌词', 'Recenter lyrics')
  function navigate(e: KeyboardEvent) {
    if (e.key === 'Escape') return send('dismiss')
    if(e.target instanceof HTMLInputElement && e.key!=='Tab') return
    const buttons = Array.from(root.current!.querySelectorAll<HTMLElement>('button:enabled,input:enabled'))
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const n = buttons.length
    const next = (i + 1) % n
    const prev = (i - 1 + n) % n
    const index = new Map([
      ['ArrowLeft', prev],
      ['ArrowUp', prev],
      ['ArrowRight', next],
      ['ArrowDown', next],
      ['Home', 0],
      ['End', n - 1],
      ['Tab', e.shiftKey ? prev : next]
    ]).get(e.key)
    if (index === undefined) return
    e.preventDefault()
    buttons[index].focus()
  }
  return (
    <main
      lang={en ? 'en' : 'zh-CN'}
      className={'tray-window' + (brightness(view.background) > brightness(view.foreground) ? ' light' : ' dark') + (view.reduce ? ' reduce' : '') + (closing ? ' closing' : '')}
      style={
        { '--base': view.background, '--fg': view.foreground, '--accent': view.accent } as CSSProperties
      }
      onKeyDown={navigate}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) send('dismiss')
      }}
    >
      <Hints />
      <div
        className="tray-menu"
        role="dialog"
        aria-label={cn('LightMusic 托盘菜单', 'LightMusic tray menu')}
        ref={root}
      >
        <div className="tray-record">
          <img
            alt=""
            src={track?.cover || fallback}
            onError={(e) => {
              e.currentTarget.src = fallback
            }}
          />
          <div className="song">
            <strong data-tip={track?.title}>{track?.title || 'LightMusic'}</strong>
            <span>
              {track
                ? track.artist || (playing ? cn('正在播放', 'Playing') : cn('已暂停', 'Paused'))
                : cn('尚未播放', 'Nothing playing')}
            </span>
          </div>
          <button
            disabled={!track}
            aria-pressed={liked}
            aria-label={liked ? cn('取消收藏', 'Unlike') : cn('收藏', 'Like')}
            onClick={() => send('like')}
          >
            <Icon name={liked ? 'favorited' : 'favorite'} />
          </button>
        </div>
        <div className="tray-controls">
          <button disabled={!track} aria-label={cn('上一首', 'Previous')} onClick={() => send('previous')}>
            <Icon name="previousSolid" />
          </button>
          <button
            className="tray-play"
            disabled={!view.available}
            aria-label={playing ? cn('暂停', 'Pause') : cn('播放', 'Play')}
            onClick={() => send('toggle')}
          >
            <PlaybackToggleIcon playing={playing} />
          </button>
          <button disabled={!track} aria-label={cn('下一首', 'Next')} data-tip={view.upcoming} onClick={() => send('next')}>
            <Icon name="nextSolid" />
          </button>
        </div>
        <div className="tray-volume">
          <button
            aria-label={view.mute ? cn('取消静音', 'Unmute') : cn('静音', 'Mute')}
            aria-pressed={view.mute}
            onClick={() => send('mute')}
          >
            <Icon name={view.mute ? 'mute' : 'volume'} />
          </button>
          <input
            type="range"
            style={rangeStyle(view.volume)}
            min={0}
            max={100}
            value={Math.round(view.volume * 100)}
            aria-label={cn('音量', 'Volume')}
            onChange={(e) => send('volume', e.target.valueAsNumber / 100)}
          />
          <output><VolumeValue en={en} value={view.volume} change={v=>send('volume',v)}/></output>
        </div>
        <div className="tray-list">
          <div className="tray-lyrics">
            <button className="tray-open" onClick={() => send('main')}>
              <Icon name="mainWindow" />
              {cn('打开 LightMusic', 'Open LightMusic')}
            </button>
            <button className="tray-tool" aria-label={cn('播放队列','Play queue')}
              data-tip={view.upcoming?cn('下一首 · ','Next · ')+view.upcoming:cn('播放队列','Play queue')}
              onClick={()=>send('queue')}><Icon name="queue"/></button>
            {view.wallpaperMode !== undefined && (
              <button className="tray-tool" data-tip={cn('动态壁纸', 'Live wallpaper')}
                aria-label={cn('动态壁纸', 'Live wallpaper')} aria-pressed={view.wallpaperMode}
                onClick={() => send('wallpaperMode')}>
                <Wallpaper />
              </button>
            )}
          </div>
          <div className="tray-lyrics">
            <button aria-pressed={view.mini} onClick={() => send('mini')}>
              <Icon name="mini" />
              {cn('迷你模式', 'Mini player')}
              {view.mini && <Check className="tray-check" />}
            </button>
            {!!view.downloadActive && <button className="tray-tool" data-tip={cn('暂停全部下载','Pause all downloads')} aria-label={cn('暂停全部下载','Pause all downloads')} onClick={()=>send('pauseDownloads')}><Icon name="pauseDownloads"/></button>}
            {!!view.downloadPaused && <button className="tray-tool" data-tip={cn('继续全部下载','Resume all downloads')} aria-label={cn('继续全部下载','Resume all downloads')} onClick={()=>send('resumeDownloads')}><Icon name="resumeDownloads"/></button>}
            <button className="tray-tool" data-tip={cn('音乐岛', 'Music Island')}
              aria-label={cn('音乐岛', 'Music Island')} aria-pressed={view.island}
              onClick={() => send('island')}>
              <Icon name="musicIsland" />
            </button>
          </div>
          <div className="tray-lyrics">
            <button aria-pressed={desktop} onClick={() => send('desktop')}>
              <Icon name="desktop" />
              {cn('桌面歌词', 'Desktop lyrics')}
              {desktop && <Check className="tray-check" />}
            </button>
            {desktop && (
              <>
                <button
                  className="tray-tool"
                  aria-label={lock}
                  data-tip={lock}
                  aria-pressed={locked}
                  onClick={() => send('lock')}
                >
                  <Icon name={locked ? 'unlock' : 'lock'} />
                </button>
                <button
                  className="tray-tool"
                  aria-label={reset}
                  data-tip={reset}
                  onClick={() => send('recenter')}
                >
                  <Icon name="recenter" />
                </button>
              </>
            )}
          </div>
        </div>
        <div className="tray-bottom">
          <button onClick={() => send('settings')}>
            <Icon name="settings" />
            {cn('设置', 'Settings')}
          </button>
          <button className="tray-quit" onClick={() => send('quit')}>
            <Power />
            {cn('退出 LightMusic', 'Quit LightMusic')}
          </button>
        </div>
      </div>
    </main>
  )
}

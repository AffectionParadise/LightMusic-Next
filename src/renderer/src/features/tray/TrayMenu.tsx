import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Check, Power, Wallpaper } from 'lucide-react'
import { brightness } from '../../../../core/palette'
import { canExtend, timerLabel, type SleepPlan } from '../../../../core/sleepClock'
import { fontFamily } from '../../../../shared/fonts'
import { bindFont, cssFont } from '../../../../shared/registerFont'
import type { TrayView } from '../../../../shared/tray'
import { ArtistButtons } from '../tracks/ArtistButtons'
import { useInputModality } from '../../lib/Interactions'
import { Icon, PlaybackToggleIcon } from '../../ui/Controls'
import { Cover } from '../../ui/Cover'
import { Reveal } from '../../ui/Disclosure'
import { VolumeValue } from '../../ui/ExactValue'
import { rangeStyle } from '../../ui/Inputs'
import { Hints, iconHint } from '../../ui/Tooltip'
import { useDialogSurface } from '../../ui/useDialogSurface'
import './tray.css'

const send = window.light.tray
const controls = 'button:enabled, input:enabled'

function navigate(e: KeyboardEvent<HTMLElement>) {
  if (e.key === 'Escape') return send('dismiss')
  if (
    e.target instanceof HTMLElement &&
    e.target.matches('.tray-menu') &&
    (e.key === ' ' || e.key === 'Enter')
  ) {
    e.preventDefault()
    if (!e.repeat) {
      const play = e.target.querySelector<HTMLButtonElement>('.tray-play:enabled')
      if (play) play.click()
      else if (e.key === 'Enter') send('main')
    }
    return
  }
  if (e.target instanceof HTMLInputElement && e.key !== 'Tab') return
  if (!['Tab', 'Home', 'End', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
  const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(controls)).filter(
    (item) => !item.closest('[inert]') && item.getClientRects().length
  )
  if (!items.length) return
  const current = document.activeElement as HTMLElement
  const index = items.indexOf(current)
  const back = e.key === 'Tab' ? e.shiftKey : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
  let next = items[(index + (back ? -1 : 1) + items.length) % items.length]
  if (index < 0) next = items[back ? items.length - 1 : 0]
  if (e.key === 'Home') next = items[0]
  if (e.key === 'End') next = items[items.length - 1]
  // Tab follows document order. Vertical navigation stays in the same
  // visual column even when a row has fewer actions or disabled buttons.
  if (index >= 0 && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    const row = (el: Element) => el.closest('[data-tray-row]')
    const rows = Array.from(new Set(items.map(row)))
    const target = rows[(rows.indexOf(row(current)) + (back ? -1 : 1) + rows.length) % rows.length]
    const center = (el: Element) => {
      const rect = el.getBoundingClientRect()
      return rect.left + rect.width / 2
    }
    const x = center(current)
    next = items
      .filter((el) => row(el) === target)
      .reduce((a, b) => (Math.abs(center(a) - x) <= Math.abs(center(b) - x) ? a : b))
  }
  e.preventDefault()
  next.focus()
}

const cn = (en: boolean) => (zh: string, english: string) => (en ? english : zh)

function TrayTimer({ plan, en }: { plan: SleepPlan; en: boolean }) {
  const [now, tick] = useState(Date.now)
  useLayoutEffect(() => {
    if (!plan.timer && !plan.latest) return
    const handle = setInterval(() => tick(Date.now()), 5000)
    return () => clearInterval(handle)
  }, [plan.timer, plan.latest])
  const t = cn(en)
  return <div className="tray-downloads" data-tray-row="">
    <Icon name="sleep" size={17} />
    <span>{timerLabel(plan, en, now, true)}{plan.quitAfter && t(' · 退出', ' · Quit')}</span>
    {(plan.timer || plan.waitingKey) && <button className="tray-tool" disabled={!canExtend(plan, now)}
      onClick={() => send('sleepExtend', plan.sleepId)}>{t('+5 分钟', '+5 min')}</button>}
    <button className="tray-tool" onClick={() => send('sleepCancel', plan.sleepId)}>{t('取消定时', 'Cancel timer')}</button>
  </div>
}

function Playback({ view }: { view: TrayView }) {
  const { track, playing, liked, en, volume, mute, upcoming } = view
  const t = cn(en)
  const main = view.mainClickThrough ? t('解锁主窗口', 'Unlock main window') : t('打开 LightMusic', 'Open LightMusic')
  const queue = t('播放队列', 'Play queue')
  const next = t('下一首', 'Next')
  const status = track
    ? playing
      ? t('正在播放', 'Playing')
      : t('已暂停', 'Paused')
    : t('尚未播放', 'Nothing playing')
  const title = track?.title || 'LightMusic'
  const subtitle = track?.artist || status
  return (
    <div className="tray-player">
      <div className="tray-record" data-tray-row="">
        <button
          className="tray-open"
          aria-label={main}
          aria-description={title + ' · ' + subtitle}
          data-tip={track ? main + ' · ' + title + ' — ' + subtitle : main}
          onClick={() => send('main')}
        />
        <span className="tray-art">
          <Cover key={track?.cover} src={track?.cover} paused={false} reduce={view.reduce} tilt={false} />
        </span>
        <span className="tray-copy" key={track?.id}>
          <strong>{title}</strong>
          <span className="tray-byline">
            {playing && (
              <span className="tray-beat">
                <i />
                <i />
                <i />
              </span>
            )}
            <span>{track?.by.length
              ? <ArtistButtons by={track.by} en={en} visit={i => send('credit', i, track.session)} />
              : subtitle}</span>
          </span>
        </span>
        <Icon name="mainWindow" size={18} />
      </div>
      <div className="tray-controls" data-tray-row="">
        <button
          disabled={!track}
          aria-pressed={liked}
          {...iconHint(liked ? t('取消收藏', 'Unlike') : t('收藏', 'Like'))}
          onClick={() => send('like')}
        >
          <Icon name={liked ? 'favorited' : 'favorite'} size={19} />
        </button>
        <button disabled={!track} {...iconHint(t('上一首', 'Previous'))} onClick={() => send('previous')}>
          <Icon name="previousSolid" size={21} />
        </button>
        <button
          className="tray-play"
          disabled={!view.available}
          {...iconHint(playing ? t('暂停', 'Pause') : t('播放', 'Play'))}
          onClick={() => send('toggle')}
        >
          <PlaybackToggleIcon playing={playing} size={23} />
        </button>
        <button
          disabled={!track}
          aria-label={next}
          data-tip={upcoming ? next + ' · ' + upcoming : next}
          onClick={() => send('next')}
        >
          <Icon name="nextSolid" size={21} />
        </button>
        <button
          aria-label={queue}
          data-tip={upcoming ? queue + ' · ' + next + ' · ' + upcoming : queue}
          onClick={() => send('queue')}
        >
          <Icon name="queue" size={19} />
        </button>
      </div>
      <div className="tray-volume" data-tray-row="">
        <button
          {...iconHint(mute ? t('取消静音', 'Unmute') : t('静音', 'Mute'))}
          aria-pressed={mute}
          onClick={() => send('mute')}
        >
          <Icon name={mute ? 'mute' : 'volume'} size={18} />
        </button>
        <input
          type="range"
          style={rangeStyle(volume)}
          min={0}
          max={100}
          value={Math.round(volume * 100)}
          aria-valuetext={Math.round(volume * 100) + '%'}
          aria-label={t('音量', 'Volume')}
          onChange={(e) => send('volume', e.target.valueAsNumber / 100)}
        />
        <output>
          <VolumeValue en={en} value={volume} change={(v) => send('volume', v)} />
        </output>
      </div>
    </div>
  )
}

function Shortcuts({ view }: { view: TrayView }) {
  const { en, desktop, locked, wallpaperMode, downloadActive = 0, downloadPaused = 0 } = view
  const t = cn(en)
  const lock = locked ? t('解锁桌面歌词', 'Unlock lyrics') : t('锁定桌面歌词', 'Lock lyrics')
  const modes = [
    view.mini && view.miniLocked
      ? { action: 'miniUnlock', active: true, label: t('解锁小窗', 'Unlock mini'), icon: <Icon name="miniUnlock" /> } as const
      : { action: 'mini', active: view.mini, label: t('迷你模式', 'Mini player'), icon: <Icon name="mini" /> } as const,
    {
      action: 'island',
      active: view.island,
      label: t('音乐岛', 'Music Island'),
      icon: <Icon name="musicIsland" />
    },
    {
      action: 'wallpaperMode',
      active: wallpaperMode,
      label: t('动态壁纸', 'Live wallpaper'),
      icon: <Wallpaper />
    }
  ] as const
  return (
    <>
      <div className="tray-modes" data-tray-row="">
        {modes.map(
          ({ action, active, label, icon }) =>
            active !== undefined && (
              <button
                key={action}
                aria-label={label}
                className="tray-tool"
                aria-pressed={active}
                onClick={() => send(action)}
              >
                {icon}
                <span>{label}</span>
                <Check className="tray-check" aria-hidden />
              </button>
            )
        )}
      </div>
      <div className="tray-lyrics" data-tray-row="">
        <button aria-pressed={desktop} onClick={() => send('desktop')}>
          <Icon name="desktop" size={18} />
          {t('桌面歌词', 'Desktop lyrics')}
          <span className="switch-indicator" aria-hidden />
        </button>
        <Reveal mode="inline" className="tray-lyric-tools">
          {desktop && (
            <>
              <button
                className="tray-tool"
                {...iconHint(lock)}
                aria-pressed={locked}
                onClick={() => send('lock')}
              >
                <Icon name={locked ? 'unlock' : 'lock'} size={17} />
              </button>
              <button
                className="tray-tool"
                {...iconHint(t('移回桌面歌词', 'Recenter lyrics'))}
                onClick={() => send('recenter')}
              >
                <Icon name="recenter" size={17} />
              </button>
            </>
          )}
        </Reveal>
      </div>
      <Reveal className="tray-jobs">
        {downloadActive + downloadPaused > 0 && (
          <div className="tray-downloads" data-tray-row="">
            <Icon name="downloads" size={18} />
            <span>{t('下载', 'Downloads')}</span>
            {downloadActive > 0 && (
              <button
                className="tray-tool"
                {...iconHint(t('暂停全部下载', 'Pause all downloads'))}
                onClick={() => send('pauseDownloads')}
              >
                <Icon name="pauseDownloads" size={17} />
                {downloadActive.toLocaleString(en ? 'en' : 'zh-CN')}
              </button>
            )}
            {downloadPaused > 0 && (
              <button
                className="tray-tool"
                {...iconHint(t('继续全部下载', 'Resume all downloads'))}
                onClick={() => send('resumeDownloads')}
              >
                <Icon name="resumeDownloads" size={17} />
                {downloadPaused.toLocaleString(en ? 'en' : 'zh-CN')}
              </button>
            )}
          </div>
        )}
      </Reveal>
    </>
  )
}

export function TrayMenu() {
  useInputModality()
  const [view, update] = useState<TrayView>()
  const [closing, close] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const off = window.light.onTray((next) => {
      close(!next)
      if (next) update(next)
    })
    send('ready')
    return off
  }, [])
  useLayoutEffect(() => {
    const font = view?.uiFont || 'system'
    bindFont('tray', font)
    document.documentElement.style.setProperty('--ui-type', cssFont(fontFamily(font) || 'Segoe UI'))
  }, [view?.uiFont])
  useDialogSurface(view?.dialog)
  const visible = !!view && !closing
  // Focus the dialog without opening a tooltip. Recover keyboard navigation
  // if the active control disappears, for example when the last job finishes.
  useLayoutEffect(() => {
    const focused = document.activeElement
    if (visible && (focused === document.body || focused?.closest('[inert], :disabled')))
      root.current?.focus({ preventScroll: true })
  }, [view, visible])
  useLayoutEffect(() => {
    if (visible) root.current?.querySelector('.tray-body')?.scrollTo(0, 0)
  }, [visible])
  if (!view) return null
  const t = cn(view.en)
  const light = brightness(view.background) > brightness(view.foreground)
  return (
    <main
      lang={view.en ? 'en' : 'zh-CN'}
      className={['tray-window', light ? 'light' : 'dark', view.reduce && 'reduce', closing && 'closing']
        .filter(Boolean)
        .join(' ')}
      style={
        {
          '--base': view.background,
          '--fg': view.foreground,
          '--accent': view.accent,
          '--tray-x': (view.origin?.x ?? 50) + '%',
          '--tray-y': (view.origin?.y ?? 100) + '%'
        } as CSSProperties
      }
      onKeyDown={navigate}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) send('dismiss')
      }}
    >
      <Hints />
      <div
        className="tray-menu tool-panel"
        role="dialog"
        tabIndex={-1}
        aria-label={t('LightMusic 托盘菜单', 'LightMusic tray menu')}
        ref={root}
        inert={closing}
      >
        <div className="tray-body">
          <Playback view={view} />
          {view.sleep && <TrayTimer plan={view.sleep} en={view.en} />}
          <Shortcuts view={view} />
        </div>
        <div className="tray-bottom" data-tray-row="">
          <button onClick={() => send('settings')}>
            <Icon name="settings" size={17} />
            {t('设置', 'Settings')}
          </button>
          <button aria-label={t('音源账号', 'Music accounts')} data-tip={t('在主窗口管理音源账号', 'Manage music accounts in the main window')} onClick={() => send('musicAccounts')}>
            <Icon name="users" size={17} />
          </button>
          <button aria-pressed={!!view.mainTop} disabled={view.mainTop === undefined}
            {...iconHint(view.mainTop ? t('取消主窗口置顶', 'Unpin main window') : t('主窗口置顶', 'Pin main window'))}
            onClick={() => send('mainTop')}>
            <Icon name={view.mainTop ? 'unpinWindow' : 'pinWindow'} size={17} />
          </button>
          <button className="tray-quit" onClick={() => send('quit')}>
            <Power />
            {t('退出 LightMusic', 'Quit LightMusic')}
          </button>
        </div>
      </div>
    </main>
  )
}

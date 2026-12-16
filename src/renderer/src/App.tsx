import { settingHelp } from './settingHelp'
import { supportsSheets } from '../../shared/sheets'
import { ClosePrompt } from './ClosePrompt'
import { TrackTools } from './TrackTools'
import { TrackShortcuts } from './TrackShortcuts'
import {
  ArrowLeftRight,
  CircleAlert,
  CircleCheck,
  FastForward,
  FolderInput,
  Headphones,
  Info,
  LayoutGrid,
  LoaderCircle,
  Rewind
} from 'lucide-react'
import { fontFamily, lyricFamily } from '../../shared/fonts'
import { useInsertionEffect, useEffect, useState, type ReactNode, type CSSProperties } from 'react'
import { Icon } from './Controls'
import { useScrollMotion } from './Interactions'
import { Choice, MenuButton, Hints, Layer, Submenu } from './Popups'
import { Queue } from './Queue'
import { MiniPlayer } from './MiniPlayer'
import { PlaybackBar } from './PlaybackBar'
import { Folia } from './Folia'
import { rangeStyle } from './Inputs'
import { Progress } from './Progress'
import { CoverBrowser } from './CoverBrowser'
import { QuickQuality } from './QuickQuality'
import { Cover, usePlaybackPage } from './Cover'
import {
  active,
  empty,
  trackByline,
  type Prefs,
  type Command,
  type State,
  type Clock
} from '../../shared/model'
import { chord, bindings } from '../../shared/keys'
import { currentLine } from '../../core/lyrics'
import catalog from '../../shared/catalog.json'
import { api, attachAudio, media, role } from './audio'
import type { Theme } from '../../core/theme'
import { Spectrum } from './Spectrum'
import { DesktopLyrics } from './DesktopLyrics'
import { Lyrics } from './lyrics'

import { Video } from './Video'
import { useCover } from './Appearance'
import { Ambient } from './Ambient'
import { Library } from './Library'
import { Options } from './Options'
import fallback from '../../../resources/icon/brand/cover.svg'
export type Send = (c: Command) => void
export type Shared = {
  s: State
  en: boolean
  send: Send
  set: (p: Partial<Prefs>) => void
  open: (name: string) => void
}
export function Btn({
  title,
  children,
  click,
  cls = '',
  disabled = false
}: {
  title: string
  children: ReactNode
  click: () => void
  cls?: string
  disabled?: boolean
}) {
  return (
    <button title={title} aria-label={title} className={'btn ' + cls} disabled={disabled} onClick={click}>
      {children}
    </button>
  )
}
const modes = ['stopAfter', 'repeatOne', 'sequence', 'repeat', 'shuffle'] as const
const toastIcons = {
  playback: CircleAlert,
  error: CircleAlert,
  info: Info,
  success: CircleCheck,
  loading: LoaderCircle,
  import: FolderInput,
  source: ArrowLeftRight
}
type Toast =
  | { message: string; kind: keyof typeof toastIcons; sourceId?: string }
  | { message: string; kind: 'mode'; icon: (typeof modes)[number] }
function commandToast(type: Command['type'], message: string): Toast {
  switch (type) {
    case 'play':
    case 'playDownload':
    case 'select':
    case 'previous':
    case 'next':
      return { message, kind: 'error' }
    case 'switchSource':
      return { message, kind: 'source' }
    case 'files':
    case 'folder':
    case 'legacy':
    case 'legacyFolder':
    case 'themeFolder':
      return { message, kind: 'import' }
    case 'clearCache':
    case 'refreshTracks':
      return { message, kind: 'success' }
    default:
      return { message, kind: 'info' }
  }
}
function ToastIcon({ toast }: { toast: Toast }) {
  if (toast.kind === 'mode') return <Icon name={toast.icon} />
  const Symbol = toastIcons[toast.kind]
  return <Symbol size={18} />
}
const labels = ['播完暂停', '单曲循环', '顺序播放', '列表循环', '随机播放']
const eng = ['Stop after track', 'Repeat one', 'Sequential', 'Repeat all', 'Shuffle']
const silent: Clock = { bins: [], time: 0, duration: 0, peak: 0, session: -1 }
export function App() {
  const [closeTray, promptClose] = useState<boolean>()
  const [s, store] = useState(empty),
    [clock, tick] = useState(silent),
    [panel, open] = useState(''),
    [queueRequest, requestQueue] = useState(0),
    [toast, note] = useState<Toast>(),
    [preview, previewTheme] = useState<string | Theme>(''),
    [narrow, stack] = useState(innerWidth < 844)
  const [drag, dragTo] = useState<{ session: number; time: number } | null>(null)
  const [ready, setReady] = useState(false)
  const p = s.prefs,
    en = p.language === 'en',
    t = active(s),
    volumeKey = t?.video && p.separateVideoVolume ? 'videoVolume' : 'volume',
    mode = p.mode - 100
  const time = clock.session === s.session ? clock.time : s.time,
    total = (clock.session === s.session ? clock.duration : 0) || s.duration || t?.duration || 0
  useInsertionEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--ui-type', fontFamily(p.uiFont) || 'Segoe UI')
    root.style.setProperty('--lyric-type', lyricFamily(p) || 'Segoe UI Variable Display')
    root.lang = en ? 'en' : 'zh-CN'
  }, [p.uiFont, p.lyricFont, en])
  const [full, expand] = usePlaybackPage(t?.id, p.reduce)
  const [browse, setBrowse] = useState(false)
  const picking = full && browse && !t?.video
  useEffect(() => {
    if (!full || t?.video) setBrowse(false)
  }, [full, t?.video])
  const sampled = useCover(t, p.coverAccent || p.spectrumColor === 'cover' || p.foliaColor === 'cover')
  const tint = p.coverAccent ? sampled : ''
  const theme: Theme =
    typeof preview === 'object'
      ? preview
      : [...catalog.themes, ...s.themes].find(
          (x) => x.id === (preview || (p.followOS ? (s.dark ? 'default' : 'day') : p.theme))
        ) || catalog.themes[0]
  useEffect(() => {
    if (t?.video && s.playing) expand(true)
  }, [s.session, t?.video])
  const send: Send = (c) => {
    if (c.type === 'closeVideo') expand(false)
    const target =
      c.type === 'play'
        ? s.tracks[c.ids[c.index || 0]]
        : c.type === 'select'
          ? s.tracks[s.queue.find((e) => e.key === c.id)?.id || '']
          : undefined
    const loading: Toast | undefined =
      c.type === 'playMv' || (c.type === 'play' && target?.video)
        ? { message: en ? 'Loading video…' : '正在载入视频…', kind: 'loading' }
        : undefined
    if (loading) note(loading)
    else if (c.type === 'play') note((current) => (current?.kind === 'loading' ? undefined : current))
    void api
      .send(c)
      .then((m) => {
        if (m && target?.video && target.source === 'LZ')
          note({ message: m, kind: 'error', sourceId: target.id })
        else if (m) note(commandToast(c.type, m))
        else if (loading) note((current) => (current === loading ? undefined : current))
      })
      .catch(() => note({ message: en ? 'Action failed' : '操作失败', kind: 'error' }))
  }
  const set = (patch: Partial<Prefs>) => send({ type: 'settings', patch })
  useEffect(() => {
    const resize = () => stack((v) => innerWidth < (v ? 868 : 844))
    window.addEventListener('resize', resize)
    const stopClose = api.onCloseRequest(promptClose)
    const tools = api.onTool((tool) => open(tool))
    const movement =
      role === 'main'
        ? api.onPlayerOffset((pixels) => {
            const el = document.querySelector('main')
            if (el) el.style.translate = pixels ? '0 ' + pixels + 'px' : ''
          })
        : undefined
    const off = api.onState(store),
      stop = attachAudio(tick)
    void api.initial().then((data) => {
      if (data) store(data)
      setReady(true)
    })
    return () => {
      stopClose()
      tools()
      movement?.()
      off()
      stop()
      window.removeEventListener('resize', resize)
    }
  }, [])
  // The player keeps its error for retry. Only a new failure or playback session should notify again.
  useEffect(() => {
    if (s.error) note({ message: s.error, kind: 'playback' })
    else note((current) => (current?.kind === 'playback' ? undefined : current))
  }, [s.error, s.session])
  useEffect(() => {
    if (!toast) return
    const handle = setTimeout(
      () => note((current) => (current === toast ? undefined : current)),
      'sourceId' in toast && toast.sourceId ? 8000 : 3500
    )
    return () => clearTimeout(handle)
  }, [toast])
  useEffect(() => {
    previewTheme('')
  }, [panel])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || closeTray !== undefined) return
      if (
        (e.target as HTMLElement).matches('input:not([type=range]),select,textarea') &&
        e.key !== 'Escape'
      )
        return
      if (e.key === 'Escape') {
        if (document.fullscreenElement || document.querySelector('.comment-panel')) return
        if (role === 'main') send({ type: 'cancelProbe' })
        if (panel) open('')
        else if (role === 'mini') send({ type: 'mini' })
        else if (picking) setBrowse(false)
        else expand(false)
      } else {
        if (!p.shortcutsOn) return
        const value = chord(e)
        const action = bindings.find((k) => p[k] === value)
        if (action === 'keyFull') return
        if (action === 'keyPrev' || action === 'keyNext')
          send({ type: action === 'keyPrev' ? 'previous' : 'next' })
        else if (action === 'keyForward' || action === 'keyRewind')
          send({
            type: 'seek',
            session: s.session,
            time: time + (action === 'keyForward' ? 1 : -1) * (t?.video ? p.videoSeek : p.seekStep)
          })
        else if (action === 'keyUp' || action === 'keyDown')
          set({
            [volumeKey]: Math.max(0, Math.min(1, p[volumeKey] + (action === 'keyUp' ? 0.05 : -0.05))),
            mute: false
          })
        else if (action === 'keyMute') set({ mute: !p.mute })
        else if (action === 'keyDesktop') send({ type: 'desktop' })
        else if (action === 'keyMini') send({ type: 'mini' })
        else if (action === 'keyHome') send({ type: 'main' })
        else if (
          action === 'keyToggle' ||
          (e.key === ' ' && !(e.target as HTMLElement).matches('button'))
        ) {
          if (!e.repeat) send({ type: 'toggle' })
        } else return
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [panel, s.session, time, full, picking, p, closeTray])
  useScrollMotion(p.wheelStep, p.reduce)
  if (!ready) return null
  const coverColor = sampled
    ? 'oklch(from ' +
      sampled +
      ' ' +
      (theme.mode === 'LIGHT' ? '.51' : '.79') +
      ' min(.16, calc(c * 1.6)) h)'
    : theme.colors.accent
  const style = {
    '--fg': theme.colors.textPrimary,
    '--accent': tint ? coverColor : theme.colors.accent,
    '--lyric': tint ? 'var(--accent)' : theme.colors.lyricHighlight || theme.colors.accent,
    '--lyric-ink': tint ? undefined : theme.colors.lyricHighlight,
    '--spectrum-mode': p.spectrumColor,
    '--spectrum':
      p.spectrumColor === 'mono'
        ? theme.colors.textPrimary
        : (p.spectrumColor === 'cover' && sampled) || (p.spectrumColor === 'follow' && tint)
          ? coverColor
          : theme.colors.spectrum || theme.colors.accent,
    '--base': theme.background,
    '--material-tint': Math.max(100 / 255, p.glassTint / 10) + '%',
    '--bar-strength': (p.barGlass - 1) * 18 + '%',
    '--size': p.fontSize + 'px'
  } as CSSProperties
  const shared = { s, en, send, set, open }
  const cn = (a: string, b: string) => (en ? b : a)
  const watching = full && !!t?.video
  const solid = role === 'main' && !watching
  const toggle = (
    <Btn
      title={s.playing ? cn('暂停', 'Pause') : cn('播放', 'Play')}
      cls="play"
      click={() => send({ type: 'toggle' })}
    >
      <Icon name={s.playing ? (solid ? 'pauseSolid' : 'pause') : solid ? 'playSolid' : 'play'} />
    </Btn>
  )
  const seekButton = (forward: boolean) => (
    <Btn
      title={
        (forward ? cn('快进', 'Forward') : cn('快退', 'Rewind')) +
        ' ' +
        (t?.video ? p.videoSeek : p.seekStep) +
        's'
      }
      disabled={!t}
      click={() =>
        send({
          type: 'seek',
          time: time + (forward ? 1 : -1) * (t?.video ? p.videoSeek : p.seekStep),
          session: s.session
        })
      }
    >
      {forward ? <FastForward /> : <Rewind />}
    </Btn>
  )
  const seekButtons = p.showSeekButtons && role === 'main'
  const skip = (
    <>
      <Btn title={cn('上一首', 'Previous')} click={() => send({ type: 'previous' })}>
        <Icon name="previous" />
      </Btn>
      {seekButtons && seekButton(false)}
      {toggle}
      {seekButtons && seekButton(true)}
      <Btn title={cn('下一首', 'Next')} click={() => send({ type: 'next' })}>
        <Icon name="next" />
      </Btn>
    </>
  )
  const liked = s.lists.find((l) => l.id === 'liked')?.ids.includes(t?.id)
  const like = (
    <Btn
      title={liked ? cn('取消收藏', 'Unlike') : cn('收藏', 'Like')}
      cls={liked ? 'on heart-button' : 'heart-button'}
      click={() => t && send({ type: 'like', ids: [t.id] })}
      disabled={!t}
    >
      <Icon name={liked ? 'favorited' : 'favorite'} />
    </Btn>
  )
  const volume = (
    <div
      className="volume"
      onWheel={(e) => {
        e.stopPropagation()
        set({
          [volumeKey]: Math.min(
            1,
            Math.max(0, Math.round(p[volumeKey] * 100 - Math.sign(e.deltaY) * 5) / 100)
          ),
          mute: false
        })
      }}
    >
      <Btn title={cn('静音', 'Mute')} click={() => set({ mute: !p.mute })}>
        <Icon name={p.mute || !p[volumeKey] ? 'mute' : 'volume'} />
      </Btn>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={p[volumeKey]}
        aria-label="Volume"
        aria-valuetext={Math.round(100 * p[volumeKey]) + '%'}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'PageUp' || e.key === 'PageDown') {
            e.preventDefault()
            set({
              [volumeKey]: Math.min(1, Math.max(0, p[volumeKey] + (e.key === 'PageUp' ? 0.05 : -0.05))),
              mute: false
            })
          }
        }}
        style={rangeStyle(p[volumeKey])}
        onChange={(e) => set({ [volumeKey]: +e.target.value, mute: false })}
      />
      <output>{Math.round(100 * p[volumeKey])}%</output>
    </div>
  )
  const names = en ? eng : labels
  const modeItems = modes.map((icon, i) => (
    <Choice
      key={icon}
      icon={icon}
      hint={settingHelp('mode', en)}
      active={i === mode}
      click={() => {
        if (mode !== i) {
          set({ mode: 100 + i })
          note({ message: names[i], kind: 'mode', icon })
        }
      }}
    >
      {names[i]}
    </Choice>
  ))
  const modesBtn = (
    <MenuButton title={names[mode]} content={modeItems}>
      <Icon name={modes[mode] || 'repeat'} />
    </MenuButton>
  )
  const speed = t?.video ? p.videoSpeed : p.speed
  const speedItems = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((n) => (
    <Choice
      key={n}
      icon="speed"
      hint={settingHelp(t?.video ? 'videoSpeed' : 'speed', en)}
      active={speed === n}
      click={() => set(t?.video ? { videoSpeed: n } : { speed: n })}
    >
      {n === 1 ? cn('正常速度', 'Normal') : n + '×'}
    </Choice>
  ))
  const speeds = (
    <MenuButton title={cn('播放速度', 'Playback speed')} cls="rate-button" content={speedItems}>
      {speed === 1 ? <Icon name="speed" /> : <small>{speed}×</small>}
    </MenuButton>
  )
  const lyricOptions = (
    <MenuButton
      title={cn('歌词选项', 'Lyric options')}
      content={
        <>
          <Choice icon="style" hint={settingHelp('style', en)} click={() => open('style')}>
            {cn('歌词样式', 'Lyric style')}
          </Choice>
          <Choice
            icon="desktop"
            hint={settingHelp('desktop', en)}
            toggle
            active={s.desktop}
            click={() => send({ type: 'desktop' })}
          >
            {cn('桌面歌词', 'Desktop lyrics')}
          </Choice>
          {p.lock && (
            <Choice icon="unlock" click={() => send({ type: 'unlock' })}>
              {cn('解锁桌面歌词', 'Unlock desktop lyrics')}
            </Choice>
          )}
          {s.desktop && (
            <Choice icon="recenter" click={() => send({ type: 'recenter' })}>
              {cn('移回桌面歌词', 'Recenter desktop lyrics')}
            </Choice>
          )}
          <Choice
            icon="translate"
            toggle
            hint={settingHelp('translation', en)}
            active={p.translation}
            click={() => set({ translation: !p.translation })}
          >
            {cn('翻译', 'Translation')}
          </Choice>
          <Choice
            icon="romaji"
            toggle
            hint={settingHelp('romaji', en)}
            active={p.romaji}
            click={() => set({ romaji: !p.romaji })}
          >
            {cn('罗马音', 'Romanization')}
          </Choice>
          <Choice
            icon="traditional"
            toggle
            hint={settingHelp('traditionalLyric', en)}
            active={p.traditionalLyric}
            click={() => set({ traditionalLyric: !p.traditionalLyric })}
          >
            {cn('繁体歌词', 'Traditional Chinese')}
          </Choice>
          <hr />
          <Choice
            icon="wordHighlight"
            toggle
            hint={settingHelp('wordByWord', en)}
            active={p.wordByWord}
            click={() => set({ wordByWord: !p.wordByWord })}
          >
            {cn('逐字高亮', 'Word-by-word highlighting')}
          </Choice>
          <Choice
            icon="simulatedWords"
            toggle
            hint={settingHelp('simulateLyrics', en)}
            active={p.simulateLyrics}
            click={() => set({ simulateLyrics: !p.simulateLyrics })}
          >
            {cn('普通歌词模拟逐字', 'Simulate word timing')}
          </Choice>
        </>
      }
    >
      <Icon name="style" />
    </MenuButton>
  )
  const pos = drag && drag.session === s.session ? drag.time : time
  const progress = (
    <Progress {...shared} time={time} total={total} video={!!t?.video} drag={drag} dragTo={dragTo} />
  )
  const effects = (
    <Btn title={cn('音效', 'Effects')} click={() => open('effects')}>
      <Icon name="effects" />
    </Btn>
  )
  const queue = (
    <Btn title={cn('播放队列', 'Play queue')} cls="queue-trigger" click={() => open('queue')}>
      <Icon name="queue" />
    </Btn>
  )
  const cover = (
    <Cover
      src={t?.cover}
      paused={!!(p.coverBounce && t && !s.playing)}
      tilt={p.coverTilt && full}
      reduce={p.reduce}
    />
  )
  const index = currentLine(s.lines, time + p.offset),
    line = s.lines[index]
  const info = (
    <div className="song">
      <strong>{t?.title || cn('轻音', 'LightMusic')}</strong>
      <span className={role === 'mini' && p.miniLyric && line?.text ? 'mini-lyric' : undefined}>
        {role === 'mini' && p.miniLyric && line?.text
          ? line.text
          : t
            ? trackByline(t)
            : cn('选择一首歌曲', 'Select a track')}
      </span>
    </div>
  )
  if (role === 'desktop')
    return (
      <DesktopLyrics {...shared} style={style} time={time} total={total}>
        {skip}
      </DesktopLyrics>
    )
  if (role === 'mini')
    return (
      <MiniPlayer
        {...shared}
        style={style}
        theme={theme}
        info={info}
        cover={cover}
        skip={skip}
        progress={progress}
        like={like}
      />
    )
  const animated =
    full &&
    !picking &&
    p.style !== 'normal' &&
    (s.lines.some((l) => l.time >= 0) || p.style.includes('52hz')) &&
    !t?.video
  const sidebar = full && !animated && !narrow && !watching && !picking
  const [tool, ...idParts] = panel.split(':')
  const toolId = idParts.join(':')
  const toolTrack = toolId ? s.tracks[toolId] : t
  const trackActions = (
    <div className="end now-actions" role="group" aria-label={cn('曲目操作', 'Track actions')}>
      {!animated && like}
      {!animated && full && !watching && p.showSheetButton && (
        <Btn title={cn('曲谱', 'Sheet music')} disabled={!supportsSheets(t)} click={() => open('sheets')}>
          <Icon name="sheetMusic" />
        </Btn>
      )}
      <MenuButton
        key={t?.id}
        cls="track-more"
        title={cn('更多操作', 'More actions')}
        disabled={!t}
        content={
          <>
            {animated && (
              <>
                <Choice
                  icon={liked ? 'favorited' : 'favorite'}
                  click={() => t && send({ type: 'like', ids: [t.id] })}
                >
                  {liked ? cn('取消收藏', 'Unlike') : cn('收藏', 'Like')}
                </Choice>
                {p.showSheetButton && supportsSheets(t) && (
                  <Choice icon="sheetMusic" click={() => open('sheets')}>
                    {cn('曲谱', 'Sheet music')}
                  </Choice>
                )}
                <Submenu icon={modes[mode] || 'repeat'} label={cn('播放模式', 'Play mode')}>
                  {modeItems}
                </Submenu>
                <Submenu icon="speed" label={cn('播放速度', 'Playback speed')}>
                  {speedItems}
                </Submenu>
                <Choice icon="effects" click={() => open('effects')}>
                  {cn('音效', 'Effects')}
                </Choice>
                <hr />
              </>
            )}
            <TrackShortcuts track={t} jobs={s.jobs} en={en} send={send} open={open} />
            <hr />
            <Choice icon={t?.video ? 'videoInfo' : 'songInfo'} click={() => open('info')}>
              {t?.video ? cn('视频信息', 'Video details') : cn('歌曲信息', 'Track details')}
            </Choice>
          </>
        }
      >
        <Icon name="more" />
      </MenuButton>
    </div>
  )
  return (
    <main
      style={style}
      className={
        'corners-' +
        p.corners +
        ' ' +
        (p.reduce ? 'reduce ' : '') +
        (p.compact ? 'compact ' : '') +
        (full ? 'full ' : '') +
        (animated ? 'visual-page ' : '') +
        (theme.mode === 'LIGHT' ? 'light' : 'dark') +
        (s.materialActive ? ' system-material' : '')
      }
      onKeyDown={(e) => {
        // An open native picker owns Escape, type-ahead and arrow navigation.
        // Keep the browser's default action while isolating player shortcuts.
        if ((e.target as Element).closest('select:open, option')) e.stopPropagation()
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (e.dataTransfer.files.length)
          void api
            .drop(
              [...e.dataTransfer.files],
              (e.target as Element).closest<HTMLElement>('[data-import-list]')?.dataset.importList
            )
            .then((message) => {
              if (message) note(commandToast('files', message))
            })
            .catch(() => note({ message: en ? 'Import failed' : '导入失败', kind: 'error' }))
      }}
    >
      {!s.materialActive && (
        <Ambient
          s={s}
          theme={theme}
          scene={animated ? 'visual' : full ? 'player' : 'home'}
          bins={clock.session === s.session ? clock.bins : undefined}
        />
      )}
      <header>
        {full ? (
          <button className="collapse" onClick={() => expand(false)} aria-label="Back">
            <Icon name="hideDetails" />
          </button>
        ) : (
          <div className="brand">
            <img src={fallback} />
            <b>轻音</b>
            <span>LightMusic</span>
          </div>
        )}
        <div className="grow" />
        <Btn title={cn('主题与配色', 'Themes')} click={() => open('theme')}>
          <Icon name="palette" />
        </Btn>
        <Btn title={cn('设置', 'Settings')} click={() => open('settings')}>
          <Icon name="settings" />
        </Btn>
        <MenuButton
          title={cn('主菜单', 'Main menu')}
          content={
            <>
              <Choice icon="file" click={() => send({ type: 'files' })}>
                {cn('添加歌曲文件', 'Add files')}
              </Choice>
              <Choice icon="folder" click={() => send({ type: 'folder' })}>
                {cn('添加文件夹', 'Add folder')}
              </Choice>
              <hr />
              <Choice icon="settings" click={() => open('settings')}>
                {cn('设置', 'Settings')}
              </Choice>
              <Choice icon="palette" click={() => open('theme')}>
                {cn('主题与配色', 'Themes')}
              </Choice>
              <Choice icon="spectrum" click={() => open('spectrum')}>
                {cn('频谱设置', 'Spectrum settings')}
              </Choice>
              <hr />
              <Choice icon="help" click={() => open('guide')}>
                {cn('首次使用指南', 'Quick start')}
              </Choice>
            </>
          }
        >
          <Icon name="menu" />
        </MenuButton>
        <div className="divider" />
        <Btn title={cn('迷你模式', 'Mini player')} click={() => send({ type: 'mini' })}>
          <Icon name="mini" />
        </Btn>
        <Btn title={cn('最小化', 'Minimize')} click={() => send({ type: 'min' })}>
          <Icon name="minimize" />
        </Btn>
        <Btn title={cn('最大化', 'Maximize')} click={() => send({ type: 'max' })}>
          <Icon name="maximize" />
        </Btn>
        <Btn title={cn('关闭', 'Close')} cls="close" click={() => send({ type: 'close' })}>
          <Icon name="close" />
        </Btn>
      </header>
      <div hidden={full} className="library-wrap">
        <Library
          {...shared}
          queueRequest={queueRequest}
          playingPage={() => {
            if (t?.video) expand(true)
          }}
        />
      </div>
      {full && animated && (
        <Folia
          s={s}
          theme={theme}
          coverColor={sampled}
          clock={clock}
          time={pos}
          duration={total}
          preview={!!drag}
        />
      )}
      {picking && <CoverBrowser {...shared} time={pos} actions={trackActions} />}
      {full && !animated && !picking && (
        <section className={'playpage ' + (watching ? 'cinema' : narrow ? 'stack' : '')}>
          {sidebar && (
            <div className="album">
              {cover}
              <div className="album-meta">
                {info}
                {trackActions}
              </div>
              <div className="bar-anchor">
                {p.spectrum && (
                  <Spectrum
                    session={s.session}
                    playing={s.playing}
                    suspended={s.mini || panel === 'spectrum'}
                    p={p}
                    open={() => open('spectrum')}
                  />
                )}
                <div className="bar-slot" />
              </div>
            </div>
          )}
          {t?.video ? (
            <Video
              {...shared}
              time={time}
              actions={
                <>
                  {trackActions}
                  {effects}
                  {queue}
                </>
              }
              progress={progress}
              transport={
                <>
                  {skip}
                  {volume}
                </>
              }
              options={
                <>
                  {modesBtn}
                  {speeds}
                </>
              }
            />
          ) : (
            <Lyrics {...shared} time={pos} total={total} preview={!!drag} />
          )}
        </section>
      )}
      {!watching && (
        <PlaybackBar mode={sidebar ? 'sidebar' : animated ? 'compact' : 'full'} reduce={p.reduce}>
          <div className="dock-card">
            <button className="openSong" aria-label="Now playing" onClick={() => expand(!full)}>
              {cover}
              {info}
            </button>
            {!sidebar && !picking && trackActions}
          </div>
          <div className="transport">
            <div className="center" data-group="transport">
              {!animated && modesBtn}
              {skip}
              {!animated && effects}
            </div>
            {progress}
          </div>
          <div className="right">
            <QuickQuality s={s} en={en} />
            {!animated && speeds}
            {volume}
            <div className="bar-tools" data-group="lyrics">
              {lyricOptions}
            </div>
            {!t?.video && (
              <button
                type="button"
                className="btn cover-trigger"
                aria-label={cn('选歌', 'Covers')}
                aria-pressed={picking}
                data-tip={picking ? cn('返回播放页', 'Back to player') : cn('按封面选歌', 'Browse covers')}
                onClick={() => {
                  if (!full) expand(true)
                  setBrowse(!picking)
                }}
              >
                <LayoutGrid size={18} />
              </button>
            )}
            {queue}
          </div>
        </PlaybackBar>
      )}
      <Hints />
      <Layer>
        {['sheets', 'mv', 'comments'].includes(tool) && toolTrack ? (
          <TrackTools
            key={tool + toolTrack.id}
            track={toolTrack}
            en={en}
            tool={tool}
            send={send}
            close={() => open('')}
          />
        ) : panel === 'queue' ? (
          <Queue
            {...shared}
            expand={() => {
              open('')
              expand(false)
              requestQueue((n) => n + 1)
            }}
          />
        ) : (
          panel && (
            <Options
              {...shared}
              theme={theme}
              bins={clock.bins}
              panel={panel}
              preview={previewTheme}
              time={time}
            />
          )
        )}
      </Layer>
      <Layer>
        {closeTray !== undefined && (
          <ClosePrompt en={en} tray={closeTray} send={send} cancel={() => promptClose(undefined)} />
        )}
      </Layer>
      <Layer>
        {toast && (
          <div className="toast" data-kind={toast.kind} role="status" aria-atomic="true">
            <span className="toast-icon" aria-hidden="true">
              <ToastIcon toast={toast} />
            </span>
            <span>{toast.message}</span>
            {'sourceId' in toast && toast.sourceId && (
              <button
                type="button"
                className="toast-source"
                onClick={() => {
                  if (toast.sourceId) send({ type: 'sourcePage', id: toast.sourceId })
                  note(undefined)
                }}
              >
                {cn('打开官网', 'Open website')}
              </button>
            )}
          </div>
        )}
      </Layer>
      <span
        hidden
        id="audio-system"
        data-clock={time}
        data-peak={clock.peak}
        data-session={s.session}
        data-engine={media.currentSrc.split('/')[2]}
      >
        <Headphones />
      </span>
    </main>
  )
}

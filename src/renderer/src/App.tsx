import { Btn } from './ui/Btn'
import type { LibraryControls } from './ui/listControls'
import { configureMemory } from './ui/browseMemory'
import { recordingLive, isXmLive } from '../../shared/ximalaya'
import { ExternalLink as ActionExternalLink } from 'lucide-react'
import { Countdown, TimerBadge } from './features/player/SleepTimer'
import { VolumeValue } from './ui/ExactValue'
import { bindFont, cssFont } from '../../shared/registerFont'
import { largeCover } from '../../shared/picture'
import { MiniByline, MiniProgress, miniPosition, miniTick } from './features/mini/MiniTimeline'
import { settingHelp } from './features/settings/settingHelp'
import { supportsSheets } from '../../shared/sheets'
import { DeveloperOverlay } from './features/settings/Recordings'
import { DecisionHost } from './ui/DecisionDialog'
import { ClosePrompt } from './ui/ClosePrompt'
import { TrackLinks } from './features/tracks/TrackLinks'
import type { CreditTarget } from '../../shared/trackCredits'
import { isBiliDetailTerm } from '../../shared/bili'
import type { OpenAuthor } from './features/comments/Comments'
import { BiliDetailsDialog } from './features/catalogue/BiliDetailsWindow'
import type { CatalogueRequest } from './features/catalogue/SearchPanel'
import { AccountActions } from './features/accounts/CloudLike'
import { TrackTools } from './features/tracks/TrackTools'
import { TrackShortcuts } from './features/tracks/TrackShortcuts'
import {
  ArrowLeftRight,
  CircleAlert,
  CircleCheck,
  FolderInput,
  Headphones,
  Info,
  LoaderCircle
} from 'lucide-react'
import { fontFamily, lyricFamily } from '../../shared/fonts'
import { useInsertionEffect, useEffect, useMemo, useState, useRef, type CSSProperties } from 'react'
import { Icon, PlaybackToggleIcon } from './ui/Controls'
import { iconHint, useOverflowHint } from './ui/Tooltip'
import { privateMode } from '../../shared/playHistory'
import { useMotion } from './lib/useMotion'
import { useInputModality, useScrollMotion } from './lib/Interactions'
import { speedControl } from './features/settings/ToneControls'
import { Choice, MenuButton, Hints, Layer, useToastAnchor } from './ui/Popups'
import { UpdateAction, UpdateMeter } from './ui/UpdateStatus'
import { Queue } from './features/player/Queue'
import { MiniPlayer } from './features/mini/MiniPlayer'
import { NebbiaControls } from './features/player/NebbiaControls'
import { FoliaTools } from './features/player/FoliaTools'
import { PlaybackBar } from './features/player/PlaybackBar'
import { Folia } from './features/lyrics/Folia'
import { FoliaNotice } from './features/lyrics/FoliaNotice'
import { rangeStyle } from './ui/Inputs'
import { Progress } from './ui/Progress'
import { CoverBrowser } from './features/player/CoverBrowser'
import { QuickQuality } from './features/tracks/QuickQuality'
import { SongCard } from './features/player/SongCard'
import { Fragment } from 'react'
import { barGroups, barSlots, barSuggestion, toggleBarSlot, bindSongTheme } from '../../shared/playerChoices'
import { displayLines } from '../../core/lyricDisplay'
import { Cover, usePlaybackPage } from './ui/Cover'
import {
  active,
  entityKey,
  empty,
  type Prefs,
  type Command,
  type State,
  type Clock
} from '../../shared/model'
import { materialOverlay } from '../../shared/windowOptions'
import { chord, bindings, editingShortcut, blockedShortcut, shortcutOverlayOpen } from '../../shared/keys'
import { commandForKey, commandKey, displayChord, legacyBinding, defaultPaletteKey } from '../../shared/commandKeys'
import catalog from '../../shared/catalog.json'
import { foliaContent, supportsFolia } from '../../shared/folia'
import { UnlockStrip } from './features/player/UnlockStrip'
import { FoliaReading, FoliaStatus } from './features/lyrics/FoliaReading'
import { FoliaSegmentation } from './features/lyrics/FoliaSegmentation'
import { togglePin } from '../../shared/foliaDirector'
import { useStyleTempo } from './audio/useStyleTempo'
import { useFoliaScan } from './audio/htdemucs/useFoliaScan'
import { FoliaThemePanel } from './features/lyrics/FoliaThemePanel'
import { generateFoliaTheme } from '../../core/foliaTheme'
import { api, attachAudio, media, role } from './audio/audio'
import type { Theme } from '../../core/theme'
import { Spectrum } from './features/spectrum/Spectrum'
import { DesktopLyrics } from './features/lyrics/DesktopLyrics'
import { Lyrics } from './features/lyrics/lyrics'
import { LyricStatus } from './features/lyrics/LyricStatus'

import { Video, type VideoControls } from './features/video/Video'
import { PictureWindow, useVideoPip } from './features/video/PictureWindow'
import { useCover, useAutoLight } from './features/settings/Appearance'
import { resolvePalette } from '../../core/palette'
import { Ambient } from './ui/Ambient'
import { VideoBackdrop } from './features/player/VideoBackdrop'
import { useDialogSurface } from './ui/useDialogSurface'
import { sceneSource } from '../../shared/sceneSource'
import { FavoriteToast } from './features/library/Favorites'
import { Library, type LibraryRequest } from './features/library/Library'
import { useQuickStart, guidedStart } from './features/library/useQuickStart'
import { PlayerHint } from './features/library/QuickStart'
import { HomePanel } from './features/catalogue/HomePanel'
import { ScratchHandle } from './features/library/ScratchHandle'
import { PodcastPanel } from './features/catalogue/PodcastPanel'
import { PlaybackToolsPanel } from './features/player/PlaybackTools'
import { SourceLoginDialog } from './features/settings/SourceAccounts'
import { DonationDialog } from './features/settings/DonationDialog'
import { Options } from './features/settings/Options'
import { CommandPalette } from './features/commands/CommandPalette'
import { modes, modeLabels, modeEnglish, playerCommands, type PaletteContext } from './features/commands/playerCommands'
import { ArtworkViewer } from './features/catalogue/Gallery'
import { imageAction } from './ui/ResourceTools'
import fallback from '../../../resources/icon/brand/cover.svg'
export type Send = (c: Command) => void
export type Shared = {
  s: State
  en: boolean
  send: Send
  set: (p: Partial<Prefs>) => void
  open: (name: string) => void
}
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
  | { message: string; kind: keyof typeof toastIcons; sourceId?: string; update?: boolean; shortcut?: string }
  | { message: string; kind: 'mode'; icon: (typeof modes)[number] }
function commandToast(type: Command['type'], message: string): Toast {
  if (type === 'playDirectory' && /^(已跳过|Skipped) /.test(message)) return { message, kind: 'info' }
  switch (type) {
    case 'play':
    case 'playDirectory':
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
// Crossing a stationary pointer during a cover switch isn't a hover request.
function trackReturnMotion(event: React.TransitionEvent<HTMLButtonElement>) {
  // React only copies propertyName on transitionend, not run or cancel.
  const { propertyName, type } = event.nativeEvent
  if (propertyName === 'left') {
    event.currentTarget.toggleAttribute('data-moving', type === 'transitionrun')
  }
}

const silent: Clock = { bins: [], time: 0, duration: 0, peak: 0, session: -1 }
type BiliDetailsRequest = { term: string; title: string }

export function App() {
  const [closeTray, promptClose] = useState<boolean>()
  const [original, store] = useState(empty),
    s = useMemo(() => {
      if(active(original)?.video) return original
      const {lines} = displayLines(original.lines,original.prefs)
      return lines===original.lines ? original : {...original,lines}
    },[original]),
    [clock, tick] = useState(silent),
    [panel, open] = useState(''),
    [creditRequest, requestCredit] = useState<Omit<CatalogueRequest, 'id'>>(),
    [pageRequest, requestPage] = useState<LibraryRequest>(),
    [biliDetails, setBiliDetails] = useState<BiliDetailsRequest>(),
    [toast, note] = useState<Toast>(),
    [preview, previewTheme] = useState<string | Theme>(''),
    [narrow, stack] = useState(innerWidth < 844),
    [shortPlayer, setShortPlayer] = useState(innerHeight < 446)
  useStyleTempo(s,role === 'main')
  useFoliaScan(role === 'main' && s.foliaScan?.session === s.session ? s.foliaScan?.job : undefined)
  const toastRef = useToastAnchor(toast)
  const [drag, dragTo] = useState<{ session: number; time: number } | null>(null)
  const [ready, setReady] = useState(false)
  const [mainVisible, setMainVisible] = useState(true)
  const suspended = role === 'main' && !mainVisible
  useEffect(() => {
    if (role !== 'main') return
    return api.onBiliDetails((detail) => {
      if (detail === null) setBiliDetails(undefined)
      else if (isBiliDetailTerm(detail?.term) && typeof detail.title === 'string' && detail.title.length <= 240)
        setBiliDetails(detail)
    })
  }, [])
  const [parkVisuals, park] = useState(false)
  useEffect(() => {
    if (!suspended) {
      park(false)
      return
    }
    // Keep the scene intact for short task switches and mini transitions.
    const timer = setTimeout(() => park(true), 3000)
    return () => clearTimeout(timer)
  }, [suspended])
  const parked = suspended && parkVisuals
  const p = s.prefs,
    en = p.language === 'en',
    t = active(s),
    volumeKey = t?.video && p.separateVideoVolume ? 'videoVolume' : 'volume',
    mode = p.mode - 100
  const mac = s.windowing?.platform === 'darwin'
  const paletteKey = commandKey(p, 'palette', mac)
  const paletteShortcut = p.shortcutsOn && paletteKey
  const commandPicks = useRef(new Map<string,number>())
  const [commandInput, seedPalette] = useState('')
  const listControls = useRef<LibraryControls | undefined>(undefined)
  const shortcut = useRef<(id: string) => void>(() => {})
  const time = clock.session === s.session ? clock.time : s.time,
    total = (clock.session === s.session ? clock.duration : 0) || s.duration || t?.duration || 0
  useInsertionEffect(() => {
    const root = document.documentElement
    bindFont('ui', p.uiFont)
    bindFont('lyrics', p.lyricFont)
    root.style.setProperty('--ui-type', cssFont(fontFamily(p.uiFont) || 'Segoe UI'))
    root.style.setProperty('--lyric-type', cssFont(lyricFamily(p) || 'Segoe UI Variable Display'))
    root.lang = en ? 'en' : 'zh-CN'
  }, [p.uiFont, p.lyricFont, en])
  const motion = useMotion(p)
  const [full, expand] = usePlaybackPage(t?.id, motion.overlays || p.powerSave)
  const songHint = useOverflowHint(t?.title ?? '')
  const videoPip = useVideoPip(role === 'main' && t?.video ? s.session : undefined, () => {
    expand(true)
    send({ type: 'main' })
  })
  const [browse, setBrowse] = useState(false)
  const initialView = useRef(false)
  useEffect(()=>{
    if(!ready || initialView.current || role!=='main')return
    initialView.current=true
    if(p.startupPlayer && t && !s.mini && p.startup!=='tray' && p.startup!=='mini') expand(true)
  },[ready])
  const requestedView=useRef<{id:string;session:number;view:string}|undefined>(undefined)
  useEffect(()=>{
    const pending=requestedView.current
    if(!pending || pending.session===s.session)return
    requestedView.current=undefined
    if(t?.id===pending.id && !t.video && !s.mini && !suspended && p.clickView===pending.view){
      expand(true)
      setBrowse(p.clickView==='covers')
    }
  },[s.session])
  const [showLyrics, setShowLyrics] = useState(false)
  const guide = useQuickStart(s, t, clock, role === 'main' && mainVisible && !s.mini, panel, full, !!drag, open, (page) => {
    open('')
    setBrowse(false)
    expand(false)
    requestPage({ page, guide: true })
  })
  const onGuideTrack = guide.onPage && guide.task.target === t?.id && guide.task.session === s.session &&
    (guide.task.phase === 'explore' || guide.task.phase === 'done')
  // Windows can minimize the player when its display disappears. Keep the
  // focused hint mounted until restore, without counting hidden playback.
  const guidePlayer = onGuideTrack && !panel && !full && !s.mini && !suspended && role === 'main'
  function readLyrics() {
    setBrowse(false)
    expand(true)
    setShowLyrics(true)
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('header .collapse')?.focus())
  }
  const playerHint = guidePlayer && (
    <PlayerHint key={s.session} s={s} en={en} guide={guide} lyrics={readLyrics} inline={narrow} />
  )
  const picking = full && browse && !t?.video
  const rememberWall = p.wallRemember && !privateMode(s) && !s.privateTrack
  const animated = full && !picking && !s.lyricGraphic && !t?.video && supportsFolia(p.style)
  const content = useMemo(() => animated ? foliaContent(s.lines) : undefined, [animated, s.lines])
  useEffect(() => {
    if ((panel === 'foliaTools' && !animated) ||
      (panel === 'foliaReading' && content !== 'reading' && content !== 'mixed')) open('')
  }, [panel, animated, content])
  const musicPage = full && !animated && !t?.video && !picking
  const playerPage = full && !picking && !t?.video
  useEffect(() => {
    if (role === 'main') api.playerPage(playerPage)
  }, [playerPage])
  const immersiveLayout = musicPage && p.immersiveCover
  const switchable = immersiveLayout && narrow
  const immersive = immersiveLayout && !(narrow && showLyrics)
  // The square cover, metadata and controls share a column. Immersive
  // artwork sits behind the controls and does not need that height.
  const sidebar = musicPage && ((!narrow && !shortPlayer) || immersive)
  const cn = (a: string, b: string) => (en ? b : a)
  useEffect(() => {
    if (!full || t?.video) setBrowse(false)
  }, [full, t?.video])
  useEffect(() => {
    if (!full || !narrow || !p.immersiveCover) setShowLyrics(false)
  }, [full, narrow, p.immersiveCover])
  const bindable = !!t && !t.video && !privateMode(s) && !s.privateTrack && !Object.hasOwn(Object.prototype,t.id)
  const fixedTheme=p.songThemeMode==='custom'
  const binding = bindable && !fixedTheme && p.songThemeMode!=='off' ? p.songThemes[t.id] : ''
  const generated = binding?.startsWith('#') ? binding : ''
  const assigned = binding && !generated && binding!=='-' && [...catalog.themes,...s.themes].find(theme=>theme.id===binding)
  const generate = bindable && p.songThemeMode==='auto' && !binding && !!t.cover
  const sampleForObs = role==='main' && bindable && !!s.obsCoverRequested
  const sampled = useCover(
    t,
    sampleForObs || generate || immersive || p.coverAccent || p.spectrumColor === 'cover' || p.foliaColor === 'cover'
  )
  useEffect(()=>{
    if (sampleForObs && sampled) api.obsSample(s.session,sampled)
  },[sampleForObs,sampled,s.session])
  const tint = assigned || fixedTheme ? '' : generated || (p.coverAccent || generate ? sampled : '')
  useEffect(()=>{
    if(role!=='main'||!generate||!sampled||!t)return
    const songThemes=bindSongTheme(p.songThemes,t.id,sampled)
    if(songThemes) void api.send({type:'settings',patch:{songThemes}})
  },[generate,t?.id,sampled])
  const selectedTheme: Theme =
    typeof preview === 'object'
      ? preview
      : [...catalog.themes, ...s.themes].find((x) => x.id === (preview || (assigned && assigned.id) || p.theme)) || catalog.themes[0]
  const auto =
    !p.followOS &&
    (p.appearanceMode === 'auto' || (p.appearanceMode === 'theme' && selectedTheme.mode === 'AUTO'))
  const automatic = useAutoLight(
    auto
      ? (!fixedTheme && p.coverAccent && !p.blendCover && t?.cover) ||
          (selectedTheme.image && 'light://theme/' + selectedTheme.image)
      : ''
  )
  const theme = useMemo(
    () => (preview ? selectedTheme : resolvePalette(selectedTheme,
      assigned || fixedTheme ? {...p,coverAccent:false} : generated || generate ? {...p,coverAccent:true,blendCover:false} : p,
      s.dark, tint, automatic)),
    [
      preview,
      selectedTheme,
      p.appearanceMode,
      p.followOS,
      p.blendCover,
      p.coverAccent,
      s.dark,
      tint, assigned, generated, generate, fixedTheme,
      automatic
    ]
  )
  const dialogScene = useMemo(
    () => s.materialActive || suspended ? undefined : sceneSource(s, theme, 'dialog', t?.cover),
    [s, theme, suspended, t?.cover]
  )
  useDialogSurface(dialogScene)
  useEffect(() => {
    if (t?.video && s.playing && !videoPip.host) expand(true)
  }, [s.session, t?.video])
  const send: Send = (c) => {
    // Send the intended state, even if two clicks arrive before the next render.
    if(c.type==='like'&&c.value===undefined){
      const saved=new Set(s.lists.find(l=>l.id==='liked')?.ids)
      c={...c,value:!c.ids.every(id=>saved.has(id))}
    }
    if(c.type==='favorite'&&c.value===undefined){
      const key=c.key
      c={...c,value:!s.favorites.some(e=>entityKey(e)===key)}
    }
    if (c.type === 'closeVideo') expand(false)
    const target =
      c.type === 'play'
        ? s.tracks[c.ids[c.index || 0]]
        : c.type === 'select'
          ? s.tracks[s.queue.find((e) => e.key === c.id)?.id || '']
          : undefined
    const viewRequest = role==='main' && target && !guide.active && !target.video &&
      p.clickView!=='stay' && !s.mini && !suspended
      ? {id:target.id,session:s.session,view:p.clickView} : undefined
    if (c.type==='play'||c.type==='select'||c.type==='playDirectory') requestedView.current=viewRequest
    const failure = target && guide.active ? guide.onPlayFailure(target.id) : undefined
    const loading: Toast | undefined =
      c.type === 'playDirectory'
        ? { message: en ? 'Loading songs…' : '正在读取目录歌曲…', kind: 'loading' }
        : c.type === 'downloadDirectory'
        ? { message: en ? 'Preparing downloads…' : '正在整理下载清单…', kind: 'loading' }
        : c.type === 'playMv' || (c.type === 'play' && target?.video)
        ? { message: en ? 'Loading video…' : '正在载入视频…', kind: 'loading' }
        : undefined
    if (loading) note(loading)
    else if (c.type === 'play') note((current) => (current?.kind === 'loading' ? undefined : current))
    void api
      .send(c)
      .then((m) => {
        if (viewRequest && requestedView.current === viewRequest) {
          if (m) requestedView.current = undefined
          else {
            // A cancelled queue confirmation may resolve successfully without
            // starting a session. Do not apply its view to a later auto advance.
            window.setTimeout(() => {
              if (requestedView.current === viewRequest) requestedView.current = undefined
            }, 1500)
          }
        }
        if (m) failure?.(m)
        if (m && target?.video && target.source === 'LZ')
          note({ message: m, kind: 'error', sourceId: target.id })
        else if (m) note(commandToast(c.type, m))
        else if (loading) note((current) => (current === loading ? undefined : current))
        else if (c.type==='queueEdit' || c.type==='insert' || c.type==='append') {
          const action=c.type==='queueEdit'?c.action:c.type
          const message:Record<string,string>={
            next:cn('已设为下一首','Playing next'), insert:cn('已设为下一首','Playing next'),
            pinLast:cn('已加到点播末尾','Added to requests'), addLast:cn('已加到点播末尾','Added to requests'),
            append:cn('已追加到队尾','Appended'), tail:cn('已移至队尾','Moved to end'),
            keep:cn('已清空待播','Cleared upcoming'), undo:cn('已撤销队列修改','Queue edit undone'),
            redo:cn('已重做队列修改','Queue edit redone')
          }
          if(message[action])note(commandToast(c.type,message[action]))
        }
      })
      .catch(() => {
        const message = en ? 'Action failed' : '操作失败'
        failure?.(message)
        note({ message, kind: 'error' })
      })
  }
  const set = (patch: Partial<Prefs>) => send({ type: 'settings', patch })
  useEffect(() => {
    const resize = () => {
      stack((v) => innerWidth < (v ? 868 : 844))
      setShortPlayer(innerHeight < 446)
    }
    window.addEventListener('resize', resize)
    const stopClose = api.onCloseRequest((tray) => {
      const modal = document.querySelector<HTMLDialogElement>('dialog:is(.decision, .color-picker, .command-palette)[open]')
      if (modal) modal.requestClose()
      else promptClose(tray)
    })
    const stopCredits = role === 'main' ? api.onCredit(visitCredit) : undefined
    const tools = api.onTool((tool) => open(tool))
    const miniFailure = role === 'main' ? api.onMiniFailure((message) => note({ message, kind: 'error' })) : undefined
    const movement =
      role === 'main'
        ? api.onPlayerOffset((pixels) => {
            const el = document.querySelector('main')
            if (el) el.style.translate = pixels ? '0 ' + pixels + 'px' : ''
          })
        : undefined
    // Audio, media keys, integrations and auxiliary clocks must keep running
    // while the hidden main window has no pixels to update.
    let visible = true, video = false, latest: Clock | undefined
    const accept = (state: State) => {
      if (role === 'main') configureMemory(state)
      video = !!active(state)?.video
      store(state)
    }
    const visibility = role === 'main' ? api.onMainVisible((shown) => {
      visible = shown
      setMainVisible(shown)
      if (shown && latest) tick(latest)
    }) : undefined
    const off = api.onState(accept)
    const stop = attachAudio(role === 'mini' ? miniTick : (clock) => {
      latest = clock
      if (visible || video || role !== 'main') tick(clock)
    })
    void api.initial().then((data) => {
      if (data) accept(data)
      setReady(true)
    })
    return () => {
      stopClose()
      tools()
      stopCredits?.()
      miniFailure?.()
      movement?.()
      visibility?.()
      off()
      stop()
      window.removeEventListener('resize', resize)
    }
  }, [])
  useEffect(() => {
    const sequence = s.performanceSequence
    if (!sequence || !ready) return
    performance.clearMarks('lm.commit')
    performance.mark('lm.commit', { detail: sequence })
    const frame = requestAnimationFrame(() => {
      performance.clearMarks('lm.frame')
      performance.mark('lm.frame', { detail: sequence })
    })
    return () => cancelAnimationFrame(frame)
  }, [s.performanceSequence, ready])
  // The player keeps its error for retry. Only a new failure or playback session should notify again.
  useEffect(() => {
    if (s.error) note({ message: s.error, kind: 'playback', sourceId: s.playbackErrorId })
    else note((current) => (current?.kind === 'playback' ? undefined : current))
  }, [s.error, s.session])
  // One notice per updater event, even if two checks return identical text.
  // About and the confirmation dialog already present their own feedback.
  useEffect(() => {
    const feedback = s.updateFeedback
    if (role !== 'main' || !feedback?.manual) return
    // Keep the in-flight notice mounted (hidden by About) so it follows the
    // user out of settings even if the network hasn't produced a new event.
    if (
      feedback.kind === 'prompt' ||
      (feedback.kind !== 'loading' && document.querySelector('.about-music:not([inert] *)'))
    ) {
      note((current) => (current && 'update' in current && current.update ? undefined : current))
      return
    }
    note({ message: s.updateMessage, kind: feedback.kind, update: true })
  }, [s.updateFeedback?.id])
  useEffect(()=>{
    if(s.favoriteNotice)note(current=>current&&'update' in current&&current.update?current:undefined)
  },[s.favoriteNotice?.id])
  useEffect(() => {
    if (!toast) return
    if (toast.kind === 'loading' && toast.update) return
    const handle = setTimeout(
      () => note((current) => (current === toast ? undefined : current)),
      ('sourceId' in toast && toast.sourceId) || (toast.kind === 'error' && toast.update) ? 8000 : 3500
    )
    return () => clearTimeout(handle)
  }, [toast])
  useEffect(() => {
    previewTheme('')
  }, [panel])
  function launchPalette(input = '') {
    seedPalette(input)
    open('commands')
  }
  const videoControls = useRef<VideoControls>(null)
  const qualityTrigger = useRef<HTMLButtonElement>(null)
  const position = useRef(time)
  useEffect(() => { position.current = time }, [time])
  const commandContext: PaletteContext = {
    position: () => position.current,
    s, en, send, set, open, time, total, liked: guide.liked,
    openQuality: () => {
      if (animated) open('foliaTools')
      requestAnimationFrame(() => qualityTrigger.current?.click())
    },
    videoControls: () => full ? videoControls.current : null,
    restorePip: videoPip.host ? videoPip.restore : undefined,
    selection: () => full ? undefined : listControls.current,
    visit(page, query, kind, source) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
      setBrowse(false)
      expand(false)
      if (page !== 'back') requestPage({ page, query, kind, source })
    },
    playPage(lyrics) {
      setBrowse(false)
      setShowLyrics(lyrics)
      expand(true)
    }
  }
  function runShortcut(id: string) {
    if (!p.shortcutsOn || panel || closeTray !== undefined || shortcutOverlayOpen()) return
    if (id === 'palette') return launchPalette()
    const row = playerCommands(commandContext, { id: undefined, text: '' }, launchPalette).find(a => a.id === id)
    if (!row) return
    if (row.disabled) note({ kind: 'info', message: row.disabled })
    else row.run()
  }
  useEffect(() => {
    shortcut.current = (id) => {
      if (p.commandKeys[id]?.global) runShortcut(id)
    }
  })
  useEffect(() => {
    if (role === 'main') return api.onCommandShortcut(id => shortcut.current(id))
  }, [])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || closeTray !== undefined || panel === 'commands') return
      if (document.querySelector('.popup-layer:not([inert]) > .bili-details-backdrop')) return
      if (e.key === 'Escape' && document.querySelector('dialog:modal')) return
      const value = chord(e)
      const zoom =
        role === 'main' && (s.windowing?.platform === 'darwin' ? e.metaKey : e.ctrlKey) &&
        !e.altKey && ['+', '=', '-', '0'].includes(e.key) &&
        !(value && p.shortcutsOn && bindings.some((k) => p[k] === value))
      // The desktop settings page owns its displayed zoom shortcuts. Keep
      // other shortcuts blocked, including when a nested picker is open.
      const zoomSettings = zoom && (panel === 'settings' || panel.startsWith('settings:'))
      if (e.key !== 'Escape' && ((panel && !zoomSettings) || blockedShortcut(e, zoomSettings ? 'zoom' : undefined)))
        return
      const editing = editingShortcut(e)
      const id = role === 'main' && p.shortcutsOn && !panel && commandForKey(p, value, mac)
      // The search bar intentionally exposes the default palette shortcut. Custom
      // bindings never override native text editing, focus navigation or IME.
      const fromSearch = id === 'palette' && value === defaultPaletteKey(mac) &&
        e.target instanceof HTMLInputElement && e.target.closest('.lookup-field')
      if (id && !legacyBinding(id) && (!editing || fromSearch)) {
        e.preventDefault()
        if (!e.repeat) runShortcut(id)
        return
      }
      if (editing && e.key !== 'Escape') return
      if (e.key === 'Escape') {
        if (document.fullscreenElement && panel) {
          e.preventDefault()
          open('')
          return
        }
        if (document.fullscreenElement || document.querySelector('.comment-panel')) return
        if (role === 'main') send({ type: 'cancelProbe' })
        if (panel) open('')
        else if (role === 'mini') send({ type: 'mini' })
        else if (picking) setBrowse(false)
        else if (s.windowing?.fullscreen) send({ type: 'fullscreen' })
        else if (full) expand(false)
        else if (
          ((guide.active && guide.onPage) || document.querySelector('.qs-inline')) &&
          !document.querySelector('.popup-menu, dialog[open]')
        ) guide.close()
        // A page may still need Escape for a selection or a transient toolbar.
        // Listener order varies as the playback clock and page state update.
        else return
      } else {
        if (zoom) {
          e.preventDefault()
          send({ type: 'uiZoom', direction: e.key === '0' ? 0 : e.key === '-' ? -1 : 1 })
          return
        }
        if (!p.shortcutsOn) return
        const action = value && bindings.find((k) => p[k] === value)
        if (action && e.repeat && !['keyUp', 'keyDown', 'keyForward', 'keyRewind'].includes(action)) {
          e.preventDefault()
          return
        }
        if (action === 'keyFull') {
          if (role === 'main' && !document.fullscreenElement && !document.querySelector('.video')) {
            e.preventDefault()
            if (!e.repeat) send({ type: 'fullscreen' })
          }
          return
        }
        if (action === 'keyPrev' || action === 'keyNext')
          send({ type: action === 'keyPrev' ? 'previous' : 'next' })
        else if (action === 'keyForward' || action === 'keyRewind')
          send({
            type: 'seek',
            session: s.session,
            time: (role === 'mini' ? miniPosition(s) : time) + (action === 'keyForward' ? 1 : -1) * (t?.video ? p.videoSeek : p.seekStep)
          })
        else if (action === 'keyUp' || action === 'keyDown')
          send({ type: 'volumeStep', direction: action === 'keyUp' ? 1 : -1 })
        else if (action === 'keyMute') set({ mute: !p.mute })
        else if (action === 'keyDesktop') send({ type: 'desktop' })
        else if (action === 'keyMini') send({ type: 'mini' })
        else if (action === 'keyHome') send({ type: 'main' })
        else if (
          action === 'keyToggle' ||
          (e.key === ' ' && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !(e.target as HTMLElement).closest('button, [role="button"], [role="checkbox"], a[href]'))
        ) {
          if (!e.repeat) send({ type: 'toggle' })
        } else return
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [panel, s, time, total, full, picking, p, closeTray])
  useScrollMotion(p.wheelStep, motion.reduce)
  useInputModality()
  const { tools: barTools, shortcuts } = useMemo(() => barGroups(p.barLayout), [p.barLayout])
  const shortcutRows = useMemo(() => {
    if (!shortcuts.length || role !== 'main' || animated || picking) return []
    const rows = playerCommands(commandContext, { id: undefined, text: '' }, launchPalette)
    return shortcuts.flatMap(({ id, hover }) => {
      const row = rows.find(action => action.id === id)
      return row ? [{ ...row, hover }] : []
    })
  }, [shortcuts, role, s, animated, picking, en, guide.liked, total])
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
    '--accent': tint && !p.blendCover ? coverColor : theme.colors.accent,
    '--lyric': tint ? 'var(--accent)' : theme.colors.lyricHighlight || theme.colors.accent,
    '--lyric-ink': tint ? undefined : theme.colors.lyricHighlight,
    '--spectrum-mode': p.spectrumColor,
    '--spectrum':
      p.spectrumColor === 'mono'
        ? theme.colors.textPrimary
        : (p.spectrumColor === 'cover' && sampled) ||
            (p.spectrumColor === 'follow' && tint && !p.blendCover)
          ? coverColor
          : theme.colors.spectrum || theme.colors.accent,
    '--base': theme.background,
    '--art-color': immersive ? sampled || theme.colors.accent : undefined,
    '--material-tint': materialOverlay(p.glassTint),
    '--bar-strength': (p.barGlass - 1) * 18 + '%'
  } as CSSProperties
  function visitCredit(target: CreditTarget) {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    requestCredit(target)
    setBrowse(false)
    expand(false)
    open('')
  }
  const visitAuthor: OpenAuthor = (a, coverOrigin) => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    requestCredit({ kind: 'userId', term: a.id, name: a.name, source: a.source, author: a, coverOrigin })
    setBrowse(false)
    expand(false)
    open('')
  }
  const shared = { s, en, send, set, open }
  const watching = full && !!t?.video
  const toggle = (
    <Btn
      title={s.playing ? cn('暂停', 'Pause') : cn('播放', 'Play')}
      cls="play"
      click={() => send({ type: 'toggle' })}
    >
      <PlaybackToggleIcon playing={s.playing} />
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
      <Icon name={forward ? 'skipAhead' : 'skipBack'} />
    </Btn>
  )
  const seekButtons = p.showSeekButtons && role === 'main'
  const skip = (
    <>
      <Btn title={cn('上一首', 'Previous')} click={() => send({ type: 'previous' })}>
        <Icon name="previousSolid" />
      </Btn>
      {seekButtons && seekButton(false)}
      {toggle}
      {seekButtons && seekButton(true)}
      <Btn title={cn('下一首', 'Next')} click={() => send({ type: 'next' })}>
        <Icon name="nextSolid" />
      </Btn>
    </>
  )
  const liked = guide.liked
  const like = (
    <Btn
      title={liked ? cn('取消收藏', 'Unlike') : cn('收藏', 'Like')}
      cls={liked ? 'on heart-button' : 'heart-button'}
      pressed={liked}
      click={() => t && send({ type: 'like', ids: [t.id] })}
      disabled={!t}
    >
      <Icon name={liked ? 'favorited' : 'favorite'} />
    </Btn>
  )
  const VolumeReadout = animated ? 'span' : 'output'
  const volume = (
    <div
      className="volume"
      style={rangeStyle(p[volumeKey])}
      onWheel={(e) => {
        e.stopPropagation()
        if (e.deltaY) send({ type: 'volumeStep', direction: e.deltaY < 0 ? 1 : -1 })
      }}
    >
      <Btn pressed={p.mute} title={p.mute ? cn('取消静音', 'Unmute') : cn('静音', 'Mute')} click={() => set({ mute: !p.mute })}>
        <Icon name={p.mute || !p[volumeKey] ? 'mute' : 'volume'} />
      </Btn>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={p[volumeKey]}
        aria-label={cn('音量', 'Volume')}
        aria-description={settingHelp(volumeKey, en)}
        data-tip={settingHelp(volumeKey, en)}
        aria-valuetext={Math.round(100 * p[volumeKey]) + '%'}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') e.stopPropagation()
          if (e.key === 'PageUp' || e.key === 'PageDown') {
            e.preventDefault()
            send({ type: 'volumeStep', direction: e.key === 'PageUp' ? 1 : -1 })
          }
        }}
        onChange={(e) => set({ [volumeKey]: +e.target.value, mute: false })}
      />
      <VolumeReadout>
        <VolumeValue en={en} value={p[volumeKey]} change={(v) => set({ [volumeKey]: v, mute: false })} />
      </VolumeReadout>
    </div>
  )
  const names = en ? modeEnglish : modeLabels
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
      {animated && <span>{names[mode]}</span>}
    </MenuButton>
  )
  const { value: speed, change: changeSpeed } = speedControl(shared)
  const speedItems = (
    <>
      {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((n) => (
        <Choice
          key={n}
          icon="speed"
          hint={settingHelp(t?.video ? 'videoSpeed' : 'speed', en)}
          active={speed === n}
          click={() => changeSpeed(n)}
        >
          {n === 1 ? cn('正常速度', 'Normal') : n + '×'}
        </Choice>
      ))}
      <hr />
      <Choice icon="speedPitch" click={() => open('effects')}>
        {cn('速度与变调', 'Speed and pitch')}
      </Choice>
    </>
  )
  const speeds = (
    <MenuButton title={cn('播放速度', 'Playback speed')} cls="rate-button" content={speedItems}>
      {animated || speed === 1 ? <Icon name="speed" /> : <small>{speed}×</small>}
      {animated && <span>{cn('速度', 'Speed')} · {speed}×</span>}
    </MenuButton>
  )
  const lyricOptions = (
    <MenuButton
      title={cn('歌词选项', 'Lyric options')}
      content={
        <>
          {!animated && !t?.video && !s.lyricGraphic && <LyricStatus s={s} time={time} en={en} />}
          {!animated && (
            <>
              <Choice icon="style" hint={settingHelp('style', en)} click={() => open('style')}>
                {cn('歌词样式', 'Lyric style')}
              </Choice>
              <Choice icon="background" click={() => open(full ? 'background:player' : 'background:home')}>
                {cn('背景', 'Background')}
              </Choice>
              <hr />
            </>
          )}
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
            icon="furigana"
            toggle
            hint={settingHelp('furigana', en)}
            active={p.furigana}
            click={() => set({ furigana: !p.furigana })}
          >
            {cn('日语假名注音', 'Japanese furigana')}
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
      <Icon name="lyricsOptions" />
      {animated && <span>{cn('歌词选项', 'Lyric options')}</span>}
    </MenuButton>
  )
  const pos = drag && drag.session === s.session ? drag.time : time
  const liveFm = isXmLive(t)
  const progress = (
    <Progress {...shared} liveFm={liveFm} time={time} total={total} video={!!t?.video} drag={drag} dragTo={dragTo} />
  )
  const effects = (
    <Btn title={cn('音效', 'Effects')} cls="effects-trigger" click={() => open('effects')}>
      <Icon name="effects" />
      {animated && <span>{cn('音效', 'Effects')}</span>}
    </Btn>
  )
  const queue = (
    <Btn title={cn('播放队列', 'Play queue')} hint={s.queueView?.next ? cn('下一首 · ','Next · ')+(s.tracks[s.queue.find(e=>e.key===s.queueView?.next)?.id??'']?.title??'') : String(s.queue.length)} cls="queue-trigger" click={() => open('queue')}>
      <Icon name="queue" />
      {animated && <span>{cn('播放队列', 'Play queue')}</span>}
    </Btn>
  )
  const cover = (
    <Cover
      action={sidebar && role === 'main' ? imageAction(t?.cover, t?.title || '', en) : undefined}
      src={full ? largeCover(t?.cover) : t?.cover}
      paused={!!(!immersive && p.coverBounce && t && !s.playing)}
      tilt={p.coverTilt && full}
      reduce={immersive || motion.feedback || p.powerSave}
    />
  )
  const credits =
    t && (role === 'main' || role === 'mini') ? (
      <TrackLinks
        track={t}
        en={en}
        navigate={role === 'mini'
          ? (_, slot) => send({ type: 'trackCredit', id: t.id, session: s.session, slot })
          : visitCredit}
      />
    ) : null
  const info = () => {
    const byline = t ? credits : cn('选择一首歌曲', 'Select a track')
    return (
      <div className="song">
        <strong ref={songHint}>{t?.title || 'LightMusic'}</strong>
        {role === 'mini' ? <MiniByline s={s}>{byline}</MiniByline> : <span>{byline}</span>}
      </div>
    )
  }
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
        info={info()}
        cover={cover}
        skip={skip}
        progress={<MiniProgress {...shared} liveFm={liveFm} total={total} video={!!t?.video} />}
        like={like}
      />
    )

  const [tool, ...idParts] = panel.split(':')
  const scoreInstrument =
    tool === 'sheets' && idParts.length === 2 && /^[1-4]$/.test(idParts[0]) && idParts[1].startsWith('KG-')
      ? Number(idParts[0])
      : 0
  const toolId = scoreInstrument ? idParts[1] : idParts.join(':')
  const toolTrack = toolId ? s.tracks[toolId] : t
  const likeShortcut = shortcutRows.some(row => row.id === 'like')
  const trackActions = (
    <div className="end now-actions" role="group" aria-label={cn('曲目操作', 'Track actions')}>
      {!likeShortcut && shortcutRows.length < 2 && like}
      {shortcutRows.map(row => (
        <div key={row.id} className="dock-slot" data-slot={row.id} data-hover={row.hover}>
          {row.id === 'like' ? like : (
            <Btn
              title={cn(row.zh, row.en)}
              disabled={!!row.disabled}
              hint={row.disabled}
              click={row.id === 'sleep' ? () => open('sleepTimer') : row.run}
            >
              <Icon name={row.icon} />
            </Btn>
          )}
        </div>
      ))}
      <MenuButton
        key={t?.id}
        cls="track-more"
        title={cn('更多操作', 'More actions')}
        disabled={!t}
        content={
          <>
            {shortcutRows.length === 2 && !likeShortcut && t &&
              <Choice icon={liked?'favorited':'favorite'} click={()=>send({type:'like',ids:[t.id]})}>
                {liked?cn('取消收藏','Unlike'):cn('收藏','Like')}
              </Choice>}
            {musicPage && (
              <Choice
                icon="immersiveArt"
                toggle
                active={p.immersiveCover}
                hint={settingHelp('immersiveCover', en)}
                click={() => set({ immersiveCover: !p.immersiveCover })}
              >
                {cn('沉浸式封面', 'Immersive cover')}
              </Choice>
            )}
            {p.showSheetButton && supportsSheets(t) && (
              <Choice icon="sheetMusic" click={() => open('sheets')}>
                {cn('曲谱', 'Sheet music')}
              </Choice>
            )}
            {t && (
              <Choice icon="playbackTools" click={() => open('playbackTools')}>
                {cn('播放工具', 'Playback tools')}
              </Choice>
            )}
            {t && s.tools && (
              <Choice icon="sleep" click={() => open('sleepTimer')}>
                {cn('定时停止', 'Sleep timer')} <Countdown compact plan={s.tools} en={en} />
              </Choice>
            )}
            <TrackShortcuts track={t} jobs={s.jobs} en={en} send={send} open={open} />
            <hr />
            <Choice icon={t?.video ? 'videoInfo' : 'songInfo'} click={() => open('info')}>
              {t?.video ? cn('视频信息', 'Video details') : cn('歌曲信息', 'Track details')}
            </Choice>
            {t && !t.video && (
              <Choice icon="stopPlayback" click={() => send({ type: 'stop' })}>
                {cn('停止播放', 'Stop playback')}
              </Choice>
            )}
          </>
        }
      >
        <Icon name="more" />
      </MenuButton>
    </div>
  )
  const dockCard = (
    <div className="dock-card">
      <div className="openSong">
        <button
          className="open-cover"
          {...iconHint(full ? cn('收起播放页', 'Collapse player') : cn('打开播放页', 'Now playing'))}
          onClick={() => {
            if (animated) open('')
            if (guidePlayer) readLyrics()
            else expand(!full)
          }}
        >
          {cover}
        </button>
        {info()}
        {privateMode(s)&&<button className="history-private-badge" aria-pressed="true" aria-label={cn('退出隐私播放','Exit private playback')} data-tip={cn('隐私播放中，点击退出','Private playback · click to exit')} onClick={()=>{if(s.prefs.historyPrivate)set({historyPrivate:false});if(s.privateSession)send({type:'history',action:'privacy',enabled:false})}}><Icon name="privateOn"/></button>}
      </div>
      {s.tools && (s.tools.sleepId || s.tools.sleepResult) &&
        <TimerBadge plan={s.tools} en={en} open={() => open('sleepTimer')} />}
      {!sidebar && !picking && trackActions}
    </div>
  )
  const browseCovers = !t?.video && (
    <button
      type="button"
      className="btn cover-trigger"
      aria-label={cn('选歌', 'Covers')}
      aria-pressed={picking}
      data-tip={picking ? cn('返回播放页', 'Back to player') : cn('按封面选歌', 'Browse covers')}
      onClick={() => {
        if (animated) open('')
        if (!full) expand(true)
        setBrowse(!picking)
      }}
    >
      {picking ? <Icon name="backToPlayer" size={18} /> : <Icon name="browseCovers" size={18} />}
      {animated && <span>{cn('按封面选歌', 'Covers')}</span>}
    </button>
  )
  const quality = <QuickQuality s={s} en={en} trigger={qualityTrigger} />
  const toolsTitle = cn('播放选项', 'Playback options')
  const pinnedStyle = bindable && p.foliaDisplay.director?.pins.some(pair => pair[0] === t?.id)
  const pinTitle = pinnedStyle ? cn('取消本曲固定','Unpin song') : cn('为本曲固定当前样式','Pin style to song')
  const nativeButtons = s.windowing?.platform === 'darwin' && p.nativeMacTrafficLights
  const controlsLeft = !nativeButtons && p.titlebarSide === 'left'
  const controls = !nativeButtons && (
    <div className="window-controls">
      <Btn title={cn('最小化', 'Minimize')} click={() => send({ type: 'min' })}>
        <Icon name="minimize" />
      </Btn>
      {!s.windowing?.fullscreen && (
        <Btn
          title={s.maximized ? cn('还原窗口', 'Restore window') : cn('最大化', 'Maximize')}
          click={() => send({ type: 'max' })}
        >
          <Icon name={s.maximized ? 'restoreWindow' : 'maximize'} />
        </Btn>
      )}
      <Btn title={cn('关闭', 'Close')} cls="close" click={() => send({ type: 'close' })}>
        <Icon name="close" />
      </Btn>
    </div>
  )
  return (
    <AccountActions.Provider value={{ settings: () => open('settings:sources'), note: (message, failed) => note({ message, kind: failed ? 'error' : 'success' }) }}>
    <main
      style={style}
      data-immersive={immersive || undefined}
      className={
        'corners-' +
        p.corners +
        ' ' +
        (motion.reduce ? 'reduce ' : '') +
        (motion.overlays ? 'still-overlays ' : '') +
        (motion.feedback ? 'still-feedback ' : '') +
        (motion.collections ? 'still-collections ' : '') +
        (p.compact ? 'compact ' : '') +
        (motion.lists ? 'still-lists ' : '') +
        (full ? 'full ' : '') +
        (animated ? 'visual-page ' : '') +
        (theme.mode === 'LIGHT' ? 'light' : 'dark') +
        (s.materialActive ? ' system-material' : '') +
        (playerPage && s.playerSurface === 'transparent' ? ' player-transparent' : '')
      }
      onKeyDown={(e) => {
        // An open native picker owns Escape, type-ahead and arrow navigation.
        // Keep the browser's default action while isolating player shortcuts.
        if ((e.target as Element).closest('select:open, option')) e.stopPropagation()
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        const destination = (e.target as Element).closest<HTMLElement>('[data-import-list]')?.dataset.importList
        if (e.dataTransfer.files.length && guidedStart && (panel === 'guide' ||
          (!panel && !full && destination === 'local' && !guide.dismissed &&
            (guide.active || !s.lists.find(l => l.id === 'local')?.ids.length)))) {
          void guide.add([...e.dataTransfer.files])
          return
        }
        if (e.dataTransfer.files.length)
          void api
            .drop([...e.dataTransfer.files], destination)
            .then((message) => {
              if (message) note(commandToast('files', message))
            })
            .catch(() => note({ message: en ? 'Import failed' : '导入失败', kind: 'error' }))
      }}
    >
      <DecisionHost en={en} paused={closeTray !== undefined} />
      {p.cardMode!=='off' && <SongCard key={s.current} {...shared} full={full} covered={!!panel || suspended || !!s.handoff || privateMode(s) || !!s.privateTrack}/>}
      {videoPip.host && t?.video && (
        <PictureWindow {...shared} pip={videoPip} time={time} total={total} style={style} reduce={motion.overlays || p.powerSave} />
      )}
      {!parked && !s.materialActive && (
        <Ambient
          s={s}
          theme={theme}
          suspended={suspended}
          scene={animated ? 'visual' : full ? 'player' : 'home'}
          bins={clock.session === s.session ? clock.bins : undefined}
        />
      )}
      {full && t && !t.video && !liveFm && !picking && !suspended && !s.mini &&
        p.videoBackdrop && p.backdropOpacity > 0 && !motion.backdrop && s.videoBackdropFile?.id && (
        <VideoBackdrop key={s.videoBackdropFile.id + s.session} id={s.videoBackdropFile.id} p={p}
          time={pos} playing={s.playing && !drag && !clock.buffering} speed={s.tools?.notes.speed || p.speed}
          failed={() => {
            set({ videoBackdrop: false })
            note({ kind: 'error', message: cn('背景视频无法播放，已恢复原背景。可在背景设置中重新开启。', 'The video could not play. Turn it back on in Background settings to retry.') })
          }} />
      )}
      <header data-controls={nativeButtons ? 'native' : controlsLeft ? 'left' : 'right'}
        data-player-blur={full && p.foliaDisplay.headerBlur || undefined}>
        {controlsLeft && controls}
        {t && content && content !== 'timed' && <FoliaStatus {...shared} content={content} />}
        {switchable && (
          <button className="art-switch" onClick={() => setShowLyrics(!showLyrics)}
            {...iconHint(showLyrics ? cn('封面', 'Cover') : cn('歌词', 'Lyrics'))}>
            <Icon name={showLyrics ? 'coverView' : 'lyricsView'} />
            <span>{showLyrics ? cn('封面', 'Cover') : cn('歌词', 'Lyrics')}</span>
          </button>
        )}
        {!full && (
          <div className="brand">
            <img src={fallback} draggable={false} />
            <b>LightMusic</b>
          </div>
        )}
        {/* Electron applies overlapping drag regions in DOM order. Keep the
            absolute return button after the spacer so its no-drag region wins. */}
        <div className="grow title-drag" />
        {full && (
          <button
            className="collapse"
            data-auto-hide={p.persistentBack ? undefined : ''}
            onClick={() => expand(false)}
            {...iconHint(cn(onGuideTrack ? '返回曲库' : '返回', 'Back'))}
            onTransitionRun={trackReturnMotion}
            onTransitionCancel={trackReturnMotion}
            onTransitionEnd={trackReturnMotion}
          >
            <Icon name="hideDetails" />
          </button>
        )}
        {recordingLive(s.fmRecording) && (
          <Btn title={cn('停止录制', 'Stop recording') + ' · ' + s.fmRecording?.title} click={() => send({type:'fmRecord',id:''})}>
            <Icon name="fmRecordStop" />
          </Btn>
        )}
        <Btn title={cn('主题与配色', 'Themes')} click={() => open('theme')}>
          <Icon name="palette" />
        </Btn>
        <Btn title={cn('设置', 'Settings')} click={() => open('settings')}>
          <Icon name="settings" />
        </Btn>
        <MenuButton
          title={cn('主菜单', 'Main menu')}
          menuClass="main-menu"
          content={
            <>
              <Choice icon="commandPalette" click={() => launchPalette()}>
                {cn('命令面板', 'Command palette')}
                {paletteShortcut && <kbd aria-hidden>{displayChord(paletteKey)}</kbd>}
              </Choice>
              <hr />
              <div className="menu-heading">{cn('本地音乐', 'Local music')}</div>
              <Choice icon="file" click={() => send({ type: 'files' })}>
                {cn('添加歌曲文件', 'Add files')}
              </Choice>
              <Choice icon="addFolder" click={() => send({ type: 'folder' })}>
                {cn('添加文件夹', 'Add folder')}
              </Choice>
              <Choice icon="homeLibrary" click={() => open('homeLibrary')}>
                {cn('家庭媒体库', 'Home library')}
              </Choice>
              <Choice icon="podcast" click={() => open('podcast')}>
                {cn('播客订阅', 'Podcasts')}
              </Choice>
              <hr />
              <div className="menu-heading">{cn('播放与显示', 'Playback and display')}</div>
              <Choice icon="musicIsland" active={!!s.island} toggle click={() => send({ type: 'island' })}>
                {cn('音乐岛', 'Music Island')}
              </Choice>
              <Choice icon="findIsland" click={() => send({ type: 'islandPosition', action: 'find' })}>
                {cn('找回音乐岛', 'Move Music Island to this display')}
              </Choice>
              <Choice icon="desktop" active={s.desktop} toggle click={() => send({ type: 'desktop' })}>
                {cn('桌面歌词', 'Desktop lyrics')}
                {p.shortcutsOn && p.keyDesktop && <kbd aria-hidden>{displayChord(p.keyDesktop)}</kbd>}
              </Choice>
              <Choice icon="mini" click={() => send({ type: 'mini' })}>
                {cn('迷你模式', 'Mini player')}
                {p.shortcutsOn && p.keyMini && <kbd aria-hidden>{displayChord(p.keyMini)}</kbd>}
              </Choice>
              <Choice icon="mainLock" disabled={!s.windowing?.tray || s.windowing.wayland}
                hint={s.windowing?.wayland ? cn('原生 Wayland 不支持点击穿透。', 'Unavailable on native Wayland.') :
                  !s.windowing?.tray ? cn('需要可用的系统托盘。', 'A working tray is required.') :
                    cn('在顶部中央控制播放。按 Esc 或从托盘打开主窗口可解锁。', 'Control playback at the top center. Press Esc or open from the tray to unlock.')}
                click={() => send({type:'mainClickThrough',enabled:true})}>
                {cn('主窗口点击穿透', 'Main window click-through')}
              </Choice>
              <Choice icon="spectrum" click={() => open('spectrum')}>
                {cn('频谱设置', 'Spectrum settings')}
              </Choice>
              <Choice icon="palette" click={() => open('theme')}>
                {cn('主题与配色', 'Themes')}
              </Choice>
              <hr />
              <div className="menu-heading">{cn('应用与帮助', 'App and help')}</div>
              <Choice icon="settings" click={() => open('settings')}>
                {cn('设置', 'Settings')}
              </Choice>
              <Choice icon="users" click={() => open('settings:sources')}>
                {cn('音源账号', 'Music accounts')}
              </Choice>
              <Choice icon="updateApp" click={() => send({ type: 'updates' })}>
                {cn('检查更新', 'Check for updates')}
              </Choice>
              <Choice icon="donate" click={() => open('donate')}>
                {cn('捐赠', 'Donate')}
              </Choice>
              <Choice icon="settingsGuide" click={() => open('guide')}>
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
        {(!p.hideFullscreenButton || s.windowing?.fullscreen) && (
          <Btn title={s.windowing?.fullscreen ? cn('退出全屏', 'Exit fullscreen') : cn('全屏', 'Fullscreen')}
            click={() => send({ type: 'fullscreen' })}>
            {s.windowing?.fullscreen ? <Icon name="toggleFullscreen" /> : <Icon name="fullscreen" />}
          </Btn>
        )}
        {!controlsLeft && controls}
      </header>
      <div hidden={full} className="library-wrap">
        <Library
          key={s.libraryRevision || 0}
          {...shared}
          guide={guide}
          playerHint={narrow && playerHint}
          controls={listControls}
          accountNotice={(message, failed) => note({ message, kind: failed ? 'error' : 'success' })}
          pageRequest={pageRequest}
          creditRequest={creditRequest}
          playingPage={() => {
            if (t?.video) expand(true)
          }}
        />
        {!full && !panel && p.scratchHandle !== 'off' && <ScratchHandle ctx={commandContext} />}
      </div>
      {full && animated && !parked && (
        <Folia
          s={s}
          send={panel ? undefined : send}
          content={content}
          theme={theme}
          coverColor={sampled}
          clock={clock}
          time={pos}
          duration={total}
          preview={suspended || !!drag}
        />
      )}
      {picking && <CoverBrowser {...shared} remember={rememberWall} credits={credits} time={pos} actions={trackActions} />}
      {full && !animated && !picking && (
        <section
          className={
            'playpage ' +
            (watching ? 'cinema' + (p.videoFocus ? ' video-focus' : '') : sidebar ? '' : 'stack')
          }
        >
          {sidebar && (
            <div className="album">
              {cover}
              <div className="album-meta">
                {info()}
                {trackActions}
              </div>
              <div className="bar-anchor">
                {p.spectrum && (
                  <Spectrum
                    session={s.session}
                    playing={s.playing}
                    suspended={suspended || s.mini || panel === 'spectrum'}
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
              controls={videoControls}
              floating={videoPip}
              collapse={() => expand(false)}
              {...shared}
              credits={credits}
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
          ) : immersive && narrow ? null : (
            <Lyrics {...shared} time={pos} total={total} preview={suspended || !!drag} />
          )}
        </section>
      )}
      {!watching && (
        <PlaybackBar
          autoHide={p.foliaAutoHide && s.playing && !panel && !drag}
          cursor={full && s.playing && !panel && !drag ? p.cursorMode : 'visible'}
          persist={p.persistentTransport}
          lift={p.barLift}
          move={barLift=>set({barLift})}
          en={en}
          expandedTools={animated && !p.hideAudioTools ? <>{like}{modesBtn}{speeds}{effects}{queue}</> : undefined}
          layout={p.barLayout}
          hideTools={full && p.hideAudioTools}
          mode={sidebar ? 'sidebar' : animated ? 'compact' : 'full'}
          finish={p.barStyle}
          lightTheme={theme.mode === 'LIGHT'}
          powerSave={p.powerSave}
          reduce={motion.feedback}
        >
          {!animated && dockCard}
          <div className="transport">
            <div className="center" data-group="transport">
              {!animated && modesBtn}
              {skip}
              {!animated && effects}
            </div>
            {!(full && p.hideAudioProgress) && progress}
          </div>
          {!animated && !(full && p.hideAudioTools) && <div className="right">
            {barTools.map(item=><Fragment key={item}>{
              item==='float'?<span className="bar-divider" aria-hidden/>:
              item==='quality'?quality:item==='speed'?speeds:item==='volume'?volume:
              item==='covers'?browseCovers:item==='queue'?queue:
              <div className="bar-tools" data-group="lyrics">{lyricOptions}</div>
            }</Fragment>)}
            {videoPip.host && (
              <Btn title={cn('退出画中画', 'Exit picture in picture')} cls="on" pressed click={videoPip.restore}>
                <Icon name="exitPip" />
              </Btn>
            )}
          </div>}
        </PlaybackBar>
      )}
      {animated && bindable && t && p.foliaRandom && !p.hideAudioTools && (
        <button className="btn folia-pin" {...iconHint(pinTitle)} aria-pressed={!!pinnedStyle}
          onClick={() => set(togglePin(p,t.id))}>
          <Icon name={pinnedStyle ? 'stylePinned' : 'pinStyle'} size={21} />
        </button>
      )}
      {animated && !p.hideAudioTools && (
        <button className="btn folia-launch" {...iconHint(toolsTitle)} aria-haspopup="dialog"
          aria-expanded={panel === 'foliaTools'} onClick={() => open('foliaTools')}>
          <Icon name="more" size={21} />
        </button>
      )}
      {!narrow && playerHint}
      <Layer fullscreen>
        <Hints />
        <ArtworkViewer en={en} />
      </Layer>
      {panel === 'commands' && (
        <CommandPalette {...commandContext} initial={commandInput} close={() => open('')}
          chosen={(id,title)=>{
            if (barSuggestion(commandPicks.current,p.barLayout,id))
              note({kind:'info',shortcut:id,message:cn('常用操作 · ','Frequent action · ')+title})
          }} />
      )}
      {panel === 'donate' && <DonationDialog en={en} close={() => open('')} />}
      <Layer portal cssTransition>
        {biliDetails && (
          <BiliDetailsDialog
            key={biliDetails.term}
            en={en}
            pageSize={s.prefs.commentPageSize}
            term={biliDetails.term}
            initialTitle={biliDetails.title}
            onAuthor={visitAuthor}
            close={() => void api.closeBiliDetails()}
            openDetails={(term, title) => void api.openBiliDetails(term, title?.slice(0, 240))}
          />
        )}
      </Layer>
      <Layer fullscreen>
        {panel === 'foliaTools' ? (
          <FoliaTools mode={p.style} title={toolsTitle} en={en} open={open}
            song={dockCard} audio={<>{volume}{quality}</>}
            playback={<>{modesBtn}{speeds}{effects}{queue}</>}
            lyrics={<>{lyricOptions}{browseCovers}{p.style === 'nebbia' && <NebbiaControls en={en} send={send} profile={p.foliaProfiles.nebbia} />}</>}
            segmentation={t && !privateMode(s) && !s.privateTrack ? (
              <button className="btn folia-segmentation-launch" onClick={() => open('foliaSegmentation')}>
                <Icon name="lyricsView" /><span>{cn('调整分词', 'Adjust segmentation')}</span>
              </button>
            ) : undefined}
            theme={t && !privateMode(s) && !s.privateTrack ? (
              <button className="btn folia-theme-launch" onClick={() => open('foliaTheme')}>
                <Icon name="palette" /><span>{cn('生成歌曲主题', 'Generate song theme')}</span>
              </button>
            ) : undefined}
            autoHide={p.foliaAutoHide} change={(foliaAutoHide) => set({ foliaAutoHide })} />
        ) : panel === 'foliaReading' ? (
          <FoliaReading {...shared} time={pos} total={total} preview={suspended || !!drag} />
        ) : panel === 'foliaSegmentation' ? (
          <FoliaSegmentation s={s} en={en} send={send} close={() => open('')} />
        ) : panel === 'foliaTheme' && t ? (
          <FoliaThemePanel
            key={s.session}
            time={pos}
            total={total}
            playing={s.playing && !drag && !clock.buffering}
            s={s}
            en={en}
            theme={generateFoliaTheme(theme, t.title, sampled || coverColor)}
            send={send}
            close={() => open('')}
          />
        ) : panel === 'sourceLogin' ? (
          <SourceLoginDialog en={en} close={() => open('')} />
        ) : panel === 'homeLibrary' ? (
          <HomePanel {...shared} />
        ) : panel === 'podcast' ? (
          <PodcastPanel {...shared} />
        ) : (panel === 'playbackTools' || panel === 'sleepTimer') && t && s.tools ? (
          <PlaybackToolsPanel timer={panel === 'sleepTimer'} key={t.id} {...shared} time={time} />
        ) : ['sheets', 'mv', 'comments'].includes(tool) && toolTrack ? (
          <TrackTools
            key={tool + toolTrack.id + scoreInstrument}
            scoreInstrument={scoreInstrument}
            pageSize={s.prefs.commentPageSize}
            track={toolTrack}
            onAuthor={visitAuthor}
            en={en}
            tool={tool}
            send={send}
            close={() => open('')}
          />
        ) : panel === 'queue' ? (
          <Queue
            details={visitCredit}
            {...shared}
            expand={(queueContext) => {
              open('')
              expand(false)
              requestPage({ page: 'queue',queueContext })
            }}
          />
        ) : (
          panel && panel !== 'commands' && panel !== 'donate' && (
            <Options
              key={panel.startsWith('settings:') ? panel : panel === 'theme' ? 'theme' : 'options'}
              guide={guide}
              {...shared}
              s={original}
              visit={(page) => {
                open('')
                setBrowse(false)
                expand(page === 'lyrics')
                if (page === 'lyrics') {
                  setShowLyrics(true)
                  requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('header .collapse')?.focus())
                } else requestPage({ page })
              }}
              theme={theme}
              bins={clock.session === s.session ? clock.bins : silent.bins}
              panel={panel}
              themePreview={preview}
              preview={previewTheme}
              time={time}
            />
          )
        )}
      </Layer>
      {closeTray !== undefined && (
        <ClosePrompt en={en} tray={closeTray} send={send} cancel={() => promptClose(undefined)} />
      )}
      {role === 'main' && !suspended && !s.mini && <FoliaNotice mode={p.style} en={en} />}
      {role === 'main' && !toast && (
        <Layer fullscreen>
          <FavoriteToast
            s={s}
            en={en}
            send={send}
            visit={(favoriteKey) => {
              open('')
              setBrowse(false)
              expand(false)
              requestPage({ page: 'liked', favoriteKey })
            }}
          />
        </Layer>
      )}
      {/* Layer needs a single conditional child for expiry. A new favorite
          notice takes over the slot immediately, without two stacked toasts. */}
      {(toast || !s.favoriteNotice) && (
        <Layer fullscreen>
          {toast && (
            <div
              ref={toastRef}
              className="toast"
              data-kind={toast.kind}
              data-update={'update' in toast ? toast.update : undefined}
              role="status"
              aria-atomic="true"
            >
              <span className="toast-icon" aria-hidden="true">
                <ToastIcon toast={toast} />
              </span>
              <span className={toast.kind === 'loading' && toast.update ? 'update-details' : undefined}>
                <span className="toast-message">{toast.message}</span>
                {toast.kind === 'loading' && toast.update && (
                  <UpdateMeter label={toast.message} feedback={s.updateFeedback} en={en} />
                )}
              </span>
              {'update' in toast && toast.update && (
                <UpdateAction feedback={s.updateFeedback} en={en} send={send} toast />
              )}
              {toast.kind === 'error' && toast.update && (
                <button type="button" className="toast-source" onClick={() => send({ type: 'updates' })}>
                  {cn('重试', 'Retry')}
                </button>
              )}
              {'shortcut' in toast && toast.shortcut && <>
                <button className="toast-source" onClick={()=>{
                  if (toast.shortcut && !barSlots(p.barLayout).includes(toast.shortcut))
                    set({barLayout:toggleBarSlot(p.barLayout,toast.shortcut)})
                  note(undefined)
                }}>{cn('加入底栏','Add to bar')}</button>
                <button className="toast-source" onClick={()=>note(undefined)}>{cn('忽略','Dismiss')}</button>
              </>}
              {'sourceId' in toast && toast.sourceId && (
                <button
                  type="button"
                  className="toast-source"
                  onClick={() => {
                    if (toast.sourceId) send({ type: 'sourcePage', id: toast.sourceId })
                    note(undefined)
                  }}
                >
                  <ActionExternalLink size={15} aria-hidden="true" className="action-symbol" />
                  {toast.kind === 'playback'
                    ? cn('到原站收听', 'Listen on site')
                    : cn('打开官网', 'Open website')}
                </button>
              )}
            </div>
          )}
        </Layer>
      )}
      <UnlockStrip {...shared} />
      <DeveloperOverlay {...shared} />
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
    </AccountActions.Provider>
  )
}

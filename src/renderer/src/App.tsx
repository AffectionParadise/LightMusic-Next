import { Btn } from './ui/Btn'
import { recordingLive } from '../../shared/ximalaya'
import { ExternalLink as ActionExternalLink } from 'lucide-react'
import { MiniProgress, miniTick } from './features/mini/MiniTimeline'
import { DeveloperOverlay } from './features/settings/Recordings'
import { DecisionHost } from './ui/DecisionDialog'
import { ClosePrompt } from './ui/ClosePrompt'
import { isBiliDetailTerm } from '../../shared/bili'
import type { OpenAuthor } from './features/comments/Comments'
import { BiliDetailsDialog } from './features/catalogue/BiliDetailsWindow'
import type { CatalogueRequest } from './features/catalogue/SearchPanel'
import { AccountActions } from './features/accounts/CloudLike'
import { TrackTools } from './features/tracks/TrackTools'
import { Headphones } from 'lucide-react'
import { useEffect, useMemo, useState, useRef } from 'react'
import { Icon } from './ui/Controls'
import { iconHint, useOverflowHint } from './ui/Tooltip'
import { privateMode } from '../../shared/playHistory'
import { useMotion } from './lib/useMotion'
import { useInputModality, useScrollMotion } from './lib/Interactions'
import { Choice, MenuButton, Hints, Layer, useToastAnchor } from './ui/Popups'
import { UpdateAction, UpdateMeter } from './ui/UpdateStatus'
import { Queue } from './features/player/Queue'
import { MiniPlayer } from './features/mini/MiniPlayer'
import { NebbiaControls } from './features/player/NebbiaControls'
import { FoliaTools } from './features/player/FoliaTools'
import { PlaybackBar } from './features/player/PlaybackBar'
import { Folia } from './features/lyrics/Folia'
import { FoliaNotice } from './features/lyrics/FoliaNotice'
import { CoverBrowser } from './features/player/CoverBrowser'
import { QuickQuality } from './features/tracks/QuickQuality'
import { SongCard } from './features/player/SongCard'
import { Fragment } from 'react'
import { barSlots, barSuggestion, toggleBarSlot } from '../../shared/playerChoices'
import { usePlaybackPage } from './ui/Cover'
import { active } from '../../shared/model'
import { displayChord } from '../../shared/commandKeys'
import { foliaContent, supportsFolia } from '../../shared/folia'
import { UnlockStrip } from './features/player/UnlockStrip'
import { FoliaReading, FoliaStatus } from './features/lyrics/FoliaReading'
import { FoliaSegmentation } from './features/lyrics/FoliaSegmentation'
import { togglePin } from '../../shared/foliaDirector'
import { FoliaThemePanel } from './features/lyrics/FoliaThemePanel'
import { generateFoliaTheme } from '../../core/foliaTheme'
import { api, media, role } from './audio/audio'
import type { Theme } from '../../core/theme'
import { Spectrum } from './features/spectrum/Spectrum'
import { DesktopLyrics } from './features/lyrics/DesktopLyrics'
import { Lyrics } from './features/lyrics/lyrics'
import { Video } from './features/video/Video'
import { PictureWindow, useVideoPip } from './features/video/PictureWindow'
import { Ambient } from './ui/Ambient'
import { VideoBackdrop } from './features/player/VideoBackdrop'
import { FavoriteToast } from './features/library/Favorites'
import { Library, type LibraryRequest } from './features/library/Library'
import { useQuickStart, guidedStart } from './features/library/useQuickStart'
import { PlayerHint } from './features/library/QuickStart'
import { HomePanel } from './features/catalogue/HomePanel'
import { ScratchHandle } from './features/library/ScratchHandle'
import { PodcastPanel } from './features/catalogue/PodcastPanel'
import { PlaybackToolsPanel } from './features/player/PlaybackTools'
import { SourceLoginDialog } from './features/settings/SourceAccounts'
import { SourceConfigDialog } from './features/settings/SourceConfigDialog'
import { DonationDialog } from './features/settings/DonationDialog'
import { Options } from './features/settings/Options'
import { CommandPalette } from './features/commands/CommandPalette'
import { ArtworkViewer } from './features/catalogue/Gallery'
import fallback from '../../../resources/icon/brand/cover.svg'
import { useAppWindow, silent } from './lib/useAppWindow'
import { useAppAppearance } from './features/settings/useAppAppearance'
import { useCommandFeedback, commandToast, ToastIcon, type Toast } from './features/commands/useCommandFeedback'
import { useAppCommands } from './features/commands/useAppCommands'
import { playbackControls } from './features/player/playbackControls'
import { playerCard } from './features/player/playerCard'

// 切换封面时经过静止指针不触发悬停。
function trackReturnMotion(event: React.TransitionEvent<HTMLButtonElement>) {
  // React 仅在过渡结束事件复制 propertyName，启动和取消时不复制。
  const { propertyName, type } = event.nativeEvent
  if (propertyName === 'left') {
    event.currentTarget.toggleAttribute('data-moving', type === 'transitionrun')
  }
}

type BiliDetailsRequest = { term: string; title: string }

export function App() {
  const [panel, open] = useState(''),
    [creditRequest, requestCredit] = useState<Omit<CatalogueRequest, 'id'>>(),
    [pageRequest, requestPage] = useState<LibraryRequest>(),
    [biliDetails, setBiliDetails] = useState<BiliDetailsRequest>(),
    [toast, note] = useState<Toast>(),
    [preview, previewTheme] = useState<string | Theme>('')
  const {
    original, s, clock, ready, mainVisible, suspended, parked, narrow, shortPlayer, closeTray, promptClose
  } = useAppWindow({
    open, miniTick, visitCredit,
    onMiniFailure: message => note({ message, kind: 'error' })
  })
  const toastRef = useToastAnchor(toast)
  const [drag, dragTo] = useState<{ session: number; time: number } | null>(null)
  useEffect(() => {
    if (role !== 'main') return
    return api.onBiliDetails((detail) => {
      if (detail === null) setBiliDetails(undefined)
      else if (isBiliDetailTerm(detail?.term) && typeof detail.title === 'string' && detail.title.length <= 240)
        setBiliDetails(detail)
    })
  }, [])
  const p = s.prefs,
    en = p.language === 'en',
    t = active(s)
  const time = clock.session === s.session ? clock.time : s.time,
    total = (clock.session === s.session ? clock.duration : 0) || s.duration || t?.duration || 0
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
  const [showLyrics, setShowLyrics] = useState(false)
  const guide = useQuickStart(s, t, clock, role === 'main' && mainVisible && !s.mini, panel, full, !!drag, open, (page) => {
    open('')
    setBrowse(false)
    expand(false)
    requestPage({ page, guide: true })
  })
  const onGuideTrack = guide.onPage && guide.task.target === t?.id && guide.task.session === s.session &&

    (guide.task.phase === 'explore' || guide.task.phase === 'done')
  // 显示器断开可能使 Windows 最小化播放器。保留焦点提示至窗口恢复，隐藏期间的播放不计入提示时长。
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
  // 方形封面、信息和控件共用一列。沉浸式封面位于控件下层，无需额外高度。
  const sidebar = musicPage && ((!narrow && !shortPlayer) || immersive)
  const cn = (a: string, b: string) => (en ? b : a)
  useEffect(() => {
    if (!full || t?.video) setBrowse(false)
  }, [full, t?.video])
  useEffect(() => {
    if (!full || !narrow || !p.immersiveCover) setShowLyrics(false)
  }, [full, narrow, p.immersiveCover])
  const { theme, style, coverColor, sampled, bindable } = useAppAppearance({ s, en }, preview, immersive, suspended)
  useEffect(() => {
    if (t?.video && s.playing && !videoPip.host) expand(true)
  }, [s.session, t?.video])
  const { send, set } = useCommandFeedback({ s, en, guide, suspended, expand, setBrowse, toast, note })
  useEffect(() => {
    previewTheme('')
  }, [panel])
  const shared = { s, en, send, set, open }
  const {
    paletteKey, paletteShortcut, commandPicks, commandInput, listControls, videoControls,
    qualityTrigger, commandContext, launchPalette, barTools, shortcutRows
  } = useAppCommands({
    ...shared, guide, time, total, full, picking, animated, panel, closeTray,
    videoPip, setBrowse, setShowLyrics, expand, requestPage, note
  })
  useScrollMotion(p.wheelStep, motion.reduce)
  useInputModality()
  if (!ready) return null
  function visitCredit(target: Omit<CatalogueRequest, 'id'>) {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    requestCredit(target)
    setBrowse(false)
    expand(false)
    open('')
  }
  const visitAuthor: OpenAuthor = (a, coverOrigin) =>
    visitCredit({ kind: 'userId', term: a.id, name: a.name, source: a.source, author: a, coverOrigin })
  const watching = full && !!t?.video
  const { skip, like, volume, modesBtn, speeds, lyricOptions, pos, liveFm, progress, effects, queue } =
    playbackControls({ shared, time, total, full, animated, liked: guide.liked, note, drag, dragTo })
  const { credits, cover, info, trackActions, dockCard, browseCovers } = playerCard({
    shared, full, animated, sidebar, immersive, picking, musicPage, guidePlayer,
    readLyrics, setBrowse, expand, feedback: motion.feedback, visitCredit, songHint,
    shortcutRows, liked: guide.liked, like
  })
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
        // 原生选择器打开时由它处理退出、输入和方向键，隔离播放器快捷键并保留浏览器默认动作。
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
        {/* Electron 按 DOM 顺序叠加拖动区域，绝对定位的返回键放在占位元素之后，确保禁拖区域优先。 */}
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
              <hr />
              <div className="menu-heading">{cn('应用与帮助', 'App and help')}</div>
              <Choice icon="settings" click={() => open('settings')}>
                {cn('设置', 'Settings')}
              </Choice>
              <Choice icon="sourceConfig" click={() => open('sourceConfig')}>
                {cn('音源配置', 'Source configuration')}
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
          corners={p.corners}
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
        ) : panel === 'sourceConfig' ? (
          <SourceConfigDialog s={s} en={en} close={() => open('')} />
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
      {/* Layer 依赖单个条件子项判断退场，新的收藏提示直接接替原位置，避免堆叠。 */}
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

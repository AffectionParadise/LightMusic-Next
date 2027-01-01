import { AppHeader } from './features/shell/AppHeader'
import { WindowControls } from './WindowControls'
import { Btn } from './ui/Btn'
import { MiniProgress, miniTick } from './features/mini/MiniTimeline'
import { DeveloperOverlay } from './features/settings/Recordings'
import { DecisionHost } from './ui/DecisionDialog'
import { ClosePrompt } from './ui/ClosePrompt'
import type { OpenAuthor } from './features/comments/Comments'
import { BiliDetailsLayer, useBiliDetails } from './features/catalogue/BiliDetailsWindow'
import type { CatalogueRequest } from './features/catalogue/SearchPanel'
import { AccountActions } from './features/accounts/CloudLike'
import { Headphones } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Icon } from './ui/Controls'
import { iconHint, useOverflowHint } from './ui/Tooltip'
import { privateMode } from '../../shared/playHistory'
import { useMotion } from './lib/useMotion'
import { useInputModality } from './lib/Interactions'
import { Hints, Layer } from './ui/Popups'
import { MiniPlayer } from './features/mini/MiniPlayer'
import { PlaybackBar } from './features/player/PlaybackBar'
import { Folia } from './features/lyrics/Folia'
import { FoliaNotice } from './features/lyrics/FoliaNotice'
import { CoverBrowser } from './features/player/CoverBrowser'
import { QuickQuality } from './features/tracks/QuickQuality'
import { SongCard } from './features/player/SongCard'
import { Fragment } from 'react'
import { barSuggestion } from '../../shared/playerChoices'
import { usePlayerPage } from './features/shell/usePlayerPage'
import { AppNotifications } from './features/shell/AppNotifications'
import { active } from '../../shared/model'
import { UnlockStrip } from './features/player/UnlockStrip'
import { togglePin } from '../../shared/foliaDirector'
import { api, media, role } from './audio/audio'
import type { Theme } from '../../core/theme'
import { Spectrum } from './features/spectrum/Spectrum'
import { DesktopLyrics } from './features/lyrics/DesktopLyrics'
import { Lyrics } from './features/lyrics/lyrics'
import { Video } from './features/video/Video'
import { PictureWindow } from './features/video/PictureWindow'
import { useVideoPip } from './features/video/useVideoPip'
import { Ambient } from './ui/Ambient'
import { VideoBackdrop } from './features/player/VideoBackdrop'
import { Library, type LibraryRequest } from './features/library/Library'
import { useQuickStart, guidedStart } from './features/library/useQuickStart'
import { PlayerHint } from './features/library/QuickStart'
import { ScratchHandle } from './features/library/ScratchHandle'
import { DonationDialog } from './features/settings/DonationDialog'
import { CommandPalette } from './features/commands/CommandPalette'
import { ArtworkViewer } from './features/catalogue/Gallery'
import { useAppWindow } from './lib/useAppWindow'
import { usePanelStack } from './lib/usePanelStack'
import { useAppAppearance } from './features/settings/useAppAppearance'
import { useCommandFeedback, commandToast, type Toast } from './features/commands/useCommandFeedback'
import { useAppCommands } from './features/commands/useAppCommands'
import { playbackControls } from './features/player/playbackControls'
import { playerCard } from './features/player/playerCard'
import { AppPanelLayer } from './features/shell/AppPanelLayer'

export function App() {
  const { panel, open, frames, reset: closePanels } = usePanelStack()
  const [creditRequest, requestCredit] = useState<Omit<CatalogueRequest, 'id'>>(),
    [pageRequest, requestPage] = useState<LibraryRequest>(),
    [toast, note] = useState<Toast>(),
    [preview, previewTheme] = useState<string | Theme>('')
  const {
    original, s, clock, ready, mainVisible, suspended, parked, narrow, shortPlayer, closeTray, promptClose
  } = useAppWindow({
    open, miniTick, visitCredit,
    onMiniFailure: message => note({ message, kind: 'error' })
  })
  const [drag, dragTo] = useState<{ session: number; time: number } | null>(null)
  const biliDetails = useBiliDetails(role === 'main')
  const p = s.prefs,
    en = p.language === 'en',
    t = active(s)
  const time = clock.session === s.session ? clock.time : s.time,
    total = (clock.session === s.session ? clock.duration : 0) || s.duration || t?.duration || 0
  const motion = useMotion(p)
  const {
    full, expand, content, setBrowse, showLyrics, setShowLyrics, watching, picking,
    playerPage, animated, musicPage, switchable, immersive, sidebar
  } = usePlayerPage({
    s, ready, main: role === 'main', narrow, shortPlayer, reduce: motion.overlays || p.powerSave,
    panel, open, report: api.playerPage
  })
  const songHint = useOverflowHint(t?.title ?? '')
  const videoPip = useVideoPip(role === 'main' && t?.video ? s.session : undefined, () => {
    expand(true)
    send({ type: 'main' })
  })
  const guide = useQuickStart(s, t, clock, role === 'main' && mainVisible && !s.mini, panel, full, !!drag, open, (page) => {
    closePanels()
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
  const rememberWall = p.wallRemember && !privateMode(s) && !s.privateTrack
  const cn = (a: string, b: string) => (en ? b : a)
  const accountNotice = (message: string, failed: boolean) => note({ message, kind: failed ? 'error' : 'success' })
  const { theme, style, coverColor, sampled, bindable } = useAppAppearance({ s, en }, preview, immersive, suspended)
  useEffect(() => {
    if (t?.video && s.playing && !videoPip.host) expand(true)
  }, [s.session, t?.video])
  const { send, set } = useCommandFeedback({ s, en, guide, suspended, expand, setBrowse, note })
  useEffect(() => {
    previewTheme('')
  }, [panel])
  const shared = { s, en, send, set, open }
  const {
    paletteShortcut, commandPicks, commandInput, listControls, videoControls,
    qualityTrigger, commandContext, launchPalette, barTools, shortcutRows
  } = useAppCommands({
    ...shared, guide, time, total, full, picking, animated, panel, closeTray,
    videoPip, setBrowse, setShowLyrics, expand, requestPage, note
  })
  useInputModality(window, { step: p.wheelStep, reduced: motion.reduce })
  if (!ready) return null
  function visitCredit(target: Omit<CatalogueRequest, 'id'>) {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    requestCredit(target)
    setBrowse(false)
    expand(false)
    closePanels()
  }
  const visitAuthor: OpenAuthor = (a, coverOrigin) =>
    visitCredit({ kind: 'userId', term: a.id, name: a.name, source: a.source, author: a, coverOrigin })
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
        info={info('mini')}
        cover={cover}
        skip={skip}
        progress={<MiniProgress {...shared} liveFm={liveFm} total={total} video={!!t?.video} />}
        like={like}
      />
    )

  const quality = <QuickQuality s={s} en={en} trigger={qualityTrigger} />
  const toolsTitle = cn('播放选项', 'Playback options')
  const pinnedStyle = bindable && p.foliaDisplay.director?.pins.some(pair => pair[0] === t?.id)
  const pinTitle = pinnedStyle ? cn('取消本曲固定','Unpin song') : cn('为本曲固定当前样式','Pin style to song')
  const nativeButtons = s.windowing?.platform === 'darwin' && p.nativeMacTrafficLights
  const controlsLeft = !nativeButtons && p.titlebarSide === 'left'
  const controls = !nativeButtons && <WindowControls s={s} en={en} send={send} />
  return (
    <AccountActions.Provider value={{ settings: () => open('settings:sources'), note: accountNotice }}>
    <main
      style={style}
      data-immersive={immersive || undefined}
      data-card-material={p.cardMaterial}
      data-card-tint={p.cardTint}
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
      {!s.materialActive && (
        <Ambient
          s={s}
          theme={theme}
          suspended={suspended}
          parked={parked}
          scene={animated ? 'visual' : full ? 'player' : 'home'}
          bins={clock.session === s.session ? clock.bins : undefined}
        />
      )}
      {playerPage && t && !liveFm && !suspended && !s.mini &&
        p.videoBackdrop && p.backdropOpacity > 0 && !motion.backdrop && s.videoBackdropFile?.id && (
        <VideoBackdrop key={s.videoBackdropFile.id + s.session} id={s.videoBackdropFile.id} p={p}
          time={pos} playing={s.playing && !drag && !clock.buffering} speed={s.tools?.notes.speed || p.speed}
          failed={() => {
            set({ videoBackdrop: false })
            note({ kind: 'error', message: cn('背景视频无法播放，已恢复原背景。可在背景设置中重新开启。', 'The video could not play. Turn it back on in Background settings to retry.') })
          }} />
      )}
      <AppHeader
        shared={shared}
        full={full}
        content={content}
        switchable={switchable}
        showLyrics={showLyrics}
        setShowLyrics={setShowLyrics}
        onGuideTrack={!!onGuideTrack}
        expand={expand}
        nativeButtons={nativeButtons}
        controlsLeft={controlsLeft}
        controls={controls}
        launchPalette={launchPalette}
        paletteShortcut={paletteShortcut}
      />
      <div hidden={full} className="library-wrap">
        <Library
          key={s.libraryRevision || 0}
          {...shared}
          guide={guide}
          playerHint={narrow && playerHint}
          controls={listControls}
          accountNotice={accountNotice}
          pageRequest={pageRequest}
          creditRequest={creditRequest}
          playingPage={() => {
            if (t?.video) expand(true)
          }}
        />
        {!full && !panel && p.scratchHandle !== 'off' && <ScratchHandle ctx={commandContext} />}
      </div>
      {animated && !parked && (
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
      {(musicPage || watching) && (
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
                {info('album')}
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
          idleMs={p.audioIdleMs}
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
        <Hints delay={p.tooltipDelay} />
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
      <BiliDetailsLayer request={biliDetails} en={en} commentOptions={p} onAuthor={visitAuthor} />
      <AppPanelLayer
        frames={frames}
        closePanels={closePanels}
        shared={shared}
        original={original}
        clock={clock}
        time={time}
        total={total}
        pos={pos}
        theme={theme}
        sampled={sampled}
        coverColor={coverColor}
        preview={preview}
        suspended={suspended}
        drag={drag}
        guide={guide}
        dockCard={dockCard}
        volume={volume}
        quality={quality}
        modesBtn={modesBtn}
        speeds={speeds}
        effects={effects}
        queue={queue}
        lyricOptions={lyricOptions}
        browseCovers={browseCovers}
        setBrowse={setBrowse}
        setShowLyrics={setShowLyrics}
        expand={expand}
        requestPage={requestPage}
        visitCredit={visitCredit}
        visitAuthor={visitAuthor}
        previewTheme={previewTheme}
      />
      {closeTray !== undefined && (
        <ClosePrompt en={en} tray={closeTray} send={send} cancel={() => promptClose(undefined)} />
      )}
      {role === 'main' && !suspended && !s.mini && <FoliaNotice mode={p.style} en={en} duration={p.noticeDuration} />}
      <AppNotifications
        shared={shared} main={role === 'main'} toast={toast} dismiss={() => note(current => current === toast ? undefined : current)}
        visit={(favoriteKey) => {
          closePanels()
          setBrowse(false)
          expand(false)
          requestPage({ page: 'liked', favoriteKey })
        }}
      />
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

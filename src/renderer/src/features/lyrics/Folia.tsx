import { useSampling } from './useSampling'
import { playbackAnalysis } from '../../lib/playbackAnalysis'
import { strokePort } from './handwriting'
import { bindOverlap, overlapTarget } from './foliaOverlap'
import { handwritingModes, stagePresentation, stageTracks } from '../../../../shared/foliaPresentation'
import { useMotion } from '../../lib/useMotion'
import { watchFrameRegions } from './frameHintRegions'
import { tuneColors } from '../../../../shared/tune'
import { largeCover } from '../../../../shared/picture'
import { lyricFamily } from '../../../../shared/fonts'
import { fontThemes } from '../../../../shared/foliaFonts'
import { foliaContent, foliaPlaceholder } from '../../../../shared/folia'
import { supportsEarlyRedraw } from '../../../../shared/foliumRedraw'
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { setCinemaRoom } from '../../audio/cinemaRoom'
import { captionContent, stageDecoration, stageTimeline } from '../../../../core/foliaCaptions'
import { instrumentalThemeTitle } from '../../../../core/foliaAiInput'
import { applyLyricSegments, lyricSegmentEntries } from '../../../../core/lyricSegmentation'
import type { Theme } from '../../../../core/theme'
import { active, type Clock, type Command, type State } from '../../../../shared/model'
import { engine } from '../../audio/dsp'
import { spectrumFrameScheduler } from '../../audio/spectrumFrameScheduler'
import cover from '../../../../../resources/icon/brand/cover.svg?inline'

function stagePosition(position: number, period: number | undefined, still: boolean, offset: number) {
  return period ? (still ? 2 : Math.max(0, position) % period) : position + offset
}

// 旧内置特效沿用字节量程和原有取平均方式，Folium 只使用归一化快照。
function levels(bins: Uint8Array, rate: number) {
  const hz = (rate || 44100) / (2 * bins.length)
  function band(from: number, to: number) {
    const start = Math.floor(from / hz)
    const end = Math.min(bins.length, Math.floor(to / hz) + 1)
    let sum = 0
    for (let i = start; i < end; i++) sum += bins[i]
    return sum / Math.max(1, end - start)
  }
  return {
    bass: band(20, 150),
    lowMid: band(150, 400),
    mid: band(400, 1200),
    vocal: band(1000, 3500),
    treble: band(3500, 12000)
  }
}

type Props = {
  coverColor: string
  s: State
  theme: Theme
  clock: Clock
  time: number
  duration: number
  preview: boolean
  studio?: boolean
  onPreviewFallback?: (mode: string) => void
  wallpaper?: boolean
  content?: ReturnType<typeof foliaContent>
  send?: (command: Command) => void
}

function stageBlend(value: unknown) {
  return value === 'screen' || value === 'multiply' ? value : undefined
}

// 町景异步编译着色器，画布挂载和实际首帧之间可能相隔数秒。
// 这些样式在纯软件后端会把全屏绘制排到下一次定位之后。只限播放页，并保留用户更低的上限。
const softwareScenes = new Set([
  'lumiere', 'hanabi', 'machi', 'nebbia', 'diorama', 'metaphor', 'tempera', 'mod:wenflash:wenflash',
  'mod:lizi-542-thunderhead:stage', 'mod:lizi-552-rainpavilion:stage', 'mod:lizi-559-highway:stage'
])

function loadTimeout(mode: string, software?: boolean) {
  return mode === 'machi' ? 20000 : software ? 15000 : 10000
}

// 沙箱管理 WebGL 上下文。仅通过私有端口接收所选歌曲、歌词时间轴和音频采样，不开放播放器接口。
export function Folia({ s, coverColor, theme, clock, time, duration, preview, studio, onPreviewFallback, wallpaper, content, send }: Props) {
  const [port, setPort] = useState<MessagePort>()
  const exporting = useSampling(port,!studio && !wallpaper)
  const [frameRevision, setFrameRevision] = useState(0)
  const [stageState, setStageState] = useState<
    'loading' | 'recovering' | 'error' | { mode?: string; blend?: 'screen' | 'multiply' }
  >('loading')
  const stageFrame = useRef<HTMLIFrameElement>(null)
  const activePort = useRef<MessagePort | undefined>(undefined)
  const watchdog = useRef<number | undefined>(undefined)
  const recoveryAttempts = useRef(0)
  const stageReady = useRef(false)
  const requestedMode = useRef<string | undefined>(undefined)
  const retryStage = (candidate: MessagePort, reason: string) => {
    if (activePort.current !== candidate || stageReady.current) return
    if (recoveryAttempts.current >= 2) {
      setStageState('error')
      return
    }
    recoveryAttempts.current += 1
    window.clearTimeout(watchdog.current)
    candidate.close()
    activePort.current = undefined
    stageReady.current = false
    setPort(undefined)
    setStageState('recovering')
    setFrameRevision((value) => value + 1)
    console.warn('Folia stage recreated after initialization failure', reason)
  }
  useEffect(() => () => {
    window.clearTimeout(watchdog.current)
    activePort.current?.close()
  }, [])
  useEffect(() => {
    if (port && stageFrame.current) return watchFrameRegions(stageFrame.current, port)
  }, [port])
  const p = s.prefs
  useEffect(() => {
    if (port && handwritingModes.includes(p.style)) return strokePort(port)
  }, [port, p.style])
  const relayActivity = !wallpaper && !studio && (p.foliaAutoHide || p.cursorMode === 'idle')
  useEffect(() => {
    if (!port || wallpaper) return
    // 关闭弹窗会露出静止指针下的内嵌帧，待真实指针事件发生再撤销键盘高亮。
    let pending = false
    let lastHost = 0
    const root = document.documentElement
    function watchPointer(event?: Event) {
      if (event) lastHost = performance.timeOrigin + event.timeStamp
      if (event?.type !== 'keydown') root.removeAttribute('data-stage-pointer')
      if (pending) return
      pending = true
      port?.postMessage({ watchPointer: true })
    }
    const wake = (e: MessageEvent) => {
      if (e.data?.activity === true && relayActivity) window.dispatchEvent(new Event('folia-activity'))
      if (typeof e.data?.stagePointer === 'number') {
        pending = false
        // 另一渲染器的迟到响应不能覆盖新按键或快速返回控件的操作。
        if (e.data.stagePointer < lastHost) return watchPointer()
        root.setAttribute('data-stage-pointer', '')
        window.dispatchEvent(new Event('folia-pointer'))
      }
    }
    const events = ['pointermove', 'pointerdown', 'keydown']
    for (const type of events) window.addEventListener(type, watchPointer, true)
    watchPointer()
    port.addEventListener('message', wake)
    port.start()
    return () => {
      for (const type of events) window.removeEventListener(type, watchPointer, true)
      root.removeAttribute('data-stage-pointer')
      port.removeEventListener('message', wake)
    }
  }, [port, relayActivity, wallpaper])
  const { lyrics: still, fps, feedback, reduce } = useMotion(p)
  const analysis = playbackAnalysis(s, !preview && !studio && !exporting && !still)
  // Chromium 软件合成与 MNN 共用 CPU。仅混音器活动时限制舞台，不改变音频时钟或已存画质配置。
  // 软光栅化时双画布转场会堵塞音频时钟消息。字幕仍按窗口分辨率绘制。
  const limitStage = s.softwareGraphics && !wallpaper && !studio && !preview
  const song = active(s)
  const autoTheme=p.foliaAiAutoTheme && p.songThemeMode!=='custom'
  const automatic = !!send && !preview && !studio && !wallpaper && !s.privateTrack && !s.privateSession &&
    !p.historyPrivate && s.playing && !song?.video && !s.loadingLyrics && p.foliaAiEnabled &&
    p.foliaAiDailyLimit > 0 && (p.foliaAiAutoSegmentation || autoTheme)
  const lyricKey = useMemo(() => automatic ? lyricSegmentEntries(s.lines).map(row => row.key).join('|') : '', [automatic, s.lines])
  const titleOnly = automatic && autoTheme && !lyricKey && song && !p.songThemes[song.id]
    ? instrumentalThemeTitle(song, s) : ''
  useEffect(() => {
    if (!automatic || !song?.id || (!lyricKey && !titleOnly)) return
    const track = song.id
    const jobId = crypto.randomUUID()
    let live = true
    const timer = window.setTimeout(async () => {
      for (const task of ['segmentation', 'theme'] as const) {
        if (!live) break
        if (task === 'segmentation' ? !lyricKey || !p.foliaAiAutoSegmentation : !autoTheme) continue
        await window.light.send({ type: 'foliaAiGenerate', auto: true, session: s.session, task, track, jobId }).catch(() => undefined)
      }
    }, 2500)
    return () => {
      live = false
      window.clearTimeout(timer)
      void window.light.send({ type: 'foliaAiCancel', jobId }).catch(() => undefined)
    }
  }, [automatic, song?.id, lyricKey, titleOnly, s.session, p.style, p.foliaAiAutoSegmentation, autoTheme,
    p.foliaAiEndpoint, p.foliaAiProvider, p.foliaAiModel, p.foliaAiDailyLimit])
  const paused = !s.playing || preview
  const stageTimeout = loadTimeout(p.style, limitStage)
  const animateStyleSwitch = !limitStage && !preview && !studio && !reduce && !feedback && !still && !p.powerSave
  const overlap = useMemo(() => overlapTarget(s, animateStyleSwitch && !wallpaper), [s, animateStyleSwitch, wallpaper])
  const previewDuration = studio ? duration : undefined
  const profile = p.foliaProfiles?.[p.style]
  const { scale, tuning, params, section, beatEffects } = profile ?? {}
  // 只改透明度的拖动不进入渲染器和 Folium 参数存储。
  const previewProfile = useMemo(
    () => ({ scale, tuning, params, section, beatEffects }),
    [scale, tuning, params, section, beatEffects]
  )
  const stageProfile = studio ? previewProfile : profile
  const kind = useMemo(() => studio ? 'timed' : content ?? foliaContent(s.lines), [s.lines, studio, content])
  const needsTitle = kind === 'empty' || kind === 'reading'
  const placeholder = useMemo(
    () => needsTitle ? foliaPlaceholder(song?.title, song?.artist, song?.album) : undefined,
    [needsTitle, song?.title, song?.artist, song?.album]
  )
  const stageDuration = placeholder?.duration ?? duration
  const display = p.foliaDisplay
  const { roman } = stageTracks(p, s.lines)
  const segmented = useMemo(
    () => song?.id ? applyLyricSegments(s.lines, p.lyricSegments?.[song.id] ?? []) : s.lines,
    [s.lines, p.lyricSegments, song?.id]
  )
  const preference = captionContent(display, p.style, params)
  const decoration = stageDecoration(p.style, stageProfile)
  const { lines, captions } = useMemo(() => placeholder
    ? { lines: placeholder.lines, captions: null }
    : stageTimeline(segmented, duration, { ...display, content: preference }, {
        translation: p.translation, romanization: p.romaji, kana: p.furigana, timed: p.wordByWord, decoration
      }), [placeholder, segmented, duration, display.rows, preference, decoration, display.subtitles, display.harmony,
        display.upcoming, p.translation, p.romaji, p.furigana, p.wordByWord])
  // 宿主播放栏可以拖动，紧凑布局已缩短舞台。只预留与实际舞台相交的部分。
  useEffect(() => {
    const frame = stageFrame.current
    if (!frame || !port || studio || wallpaper || !captions) return
    const host = frame.closest('main')
    if (!host) return
    const bar = host.querySelector<HTMLElement>('.playback-bar')
    const header = host.querySelector('header')
    let tools: HTMLElement | null = null
    let last = -1, lastTop = -1, raised = false
    const update = () => {
      const next = bar?.querySelector<HTMLElement>(':scope > .compact-tools') ?? null
      if (tools !== next) {
        if (tools) size.unobserve(tools)
        tools = next
        if (tools) size.observe(tools)
      }
      const rect = frame.getBoundingClientRect()
      // 工具架和空闲播放栏都有暂时的位移。按布局坐标避让，退场完成后再释放占位。
      const offset = bar && tools?.offsetParent === bar && tools.offsetHeight
        ? bar.clientTop + tools.offsetTop : 0
      const lift = offset < 0
      const parent = bar?.offsetParent
      const dockTop = bar && parent
        ? parent.getBoundingClientRect().top + parent.clientTop - parent.scrollTop + bar.offsetTop
        : rect.bottom
      const inset = bar?.offsetHeight ? Math.max(0, Math.ceil(rect.bottom - dockTop - offset)) : 0
      const top = Math.max(0, Math.ceil((header?.getBoundingClientRect().bottom ?? 0) - rect.top))
      if (inset === last && top === lastTop && raised === lift) return
      port.postMessage({
        captionInset: inset, captionTop: top, captionTools: lift,
        captionMotion: last >= 0 && raised !== lift && !reduce && !feedback && !still
      })
      last = inset
      lastTop = top
      raised = lift
    }
    const size = new ResizeObserver(update)
    size.observe(frame)
    if (header) size.observe(header)
    const observer = new MutationObserver(update)
    observer.observe(host, { attributes: true, attributeFilter: ['style', 'class'] })
    if (bar) {
      size.observe(bar)
      observer.observe(bar, { childList: true })
    }
    update()
    return () => { size.disconnect(); observer.disconnect() }
  }, [port, studio, wallpaper, !!captions, reduce, feedback, still])
  // Folium 将歌词数组用作挂载键，每次调整都克隆数组会重建预览并打断输入。
  // 同一录音重开也会产生新会话，不能假定旧端口上的待处理歌词已经挂载。
  const sent = useRef<{
    port: MessagePort; session: number; seed?: string; lines: typeof lines; captions: typeof captions
  } | null>(null)
  useEffect(() => () => port?.close(), [port])
  useEffect(()=>{
    if(!port || wallpaper || studio || !display.cinema?.spatial || !display.cinema.enabled)return
    const room=(event:MessageEvent)=>{
      if(event.data && Object.hasOwn(event.data,'reflections'))setCinemaRoom(port,event.data.reflections)
    }
    port.addEventListener('message',room)
    return ()=>{
      port.removeEventListener('message',room)
      setCinemaRoom(port,null)
    }
  },[port,wallpaper,studio,display.cinema?.enabled,display.cinema?.spatial])
  // 配置和首个频谱是两条消息，复用的画布可能在两者之间初始化。只在发送配置时读取起点，
  // 避免把逐帧时间加入配置依赖，也不能用尚未交接的上一首位置。
  const handoffTime = useEffectEvent(() =>
    stagePosition(clock.session === s.session ? time : 0, placeholder?.duration, still, p.offset))
  // 同一提交内依次排入配置、新连接的采样器和时钟。暂停定位无法依赖下一次播放采样补发。
  useLayoutEffect(() => {
    if (!port) return
    const original = p.foliaColor === 'original'
    const side = theme.mode === 'LIGHT' ? 'light' : 'dark'
    const imported = !original ? display.pair?.[side] : undefined
    const detail = imported ?? (!original ? theme.folia?.[side] : undefined)
    const manual = p.style === 'tune' && p.tuneKeywordColors ? tuneColors(p.tuneKeywords) : []
    const track = !placeholder && roman ? 'romanization' : 'translation'
    const fonts = fontThemes(display.fonts)
    const presentation = stagePresentation(display, track)
    port.postMessage({
      config: {
        fontKey: p.lyricFont === 'inherit' ? p.uiFont : p.lyricFont,
        mode: p.style,
        // 播放页拖动或挂起时也会传入 preview，此时仍属于真实会话。
        isPreviewMode: !!studio,
        hostBackground: display.background === 'host',
        sceneHost: !wallpaper && !studio,
        cinema: !wallpaper && !studio ? display.cinema : undefined,
        calmScene: reduce || feedback,
        lowScene: limitStage || p.powerSave,
        softwareStage: limitStage,
        stageTimeout,
        wallpaper,
        relayActivity,
        staticMode: still,
        frameLimit: limitStage ? Math.min(fps || 24, softwareScenes.has(p.style) ? 15 : 24) : fps,
        renderScale: limitStage ? Math.min(p.lyricRenderScale, 0.5) : p.lyricRenderScale,
        antialias: limitStage ? 'off' : p.lyricAntialias,
        sampling: limitStage ? undefined : display.sampling,
        exporting,
        quantize:
          p.glowQuantize === 'on' || (p.glowQuantize === 'auto' && /linux/i.test(navigator.userAgent)),
        profile: stageProfile,
        visualizerTunings: {
          tune: { character: p.tuneCharacter, scene: p.tuneScene, keywordColors: p.tuneKeywordColors }
        },
        songTitle: song?.title,
        songArtist: song?.artist,
        songAlbum: song?.album,
        coverUrl: largeCover(song?.cover) || cover,
        seed: song?.id,
        ...(sent.current?.port === port && sent.current.session === s.session && sent.current.seed === song?.id &&
          sent.current.lines === lines && sent.current.captions === captions ? {} : { lines, captions }),
        paused,
        duration: stageDuration,
        language: p.language === 'en' ? 'en' : 'zh-CN',
        theme: {
          name: 'LightMusic',
          wordColors: !display.keywords || (p.style === 'tune' && !p.tuneKeywordColors) ? undefined : manual.length ? manual : detail?.wordColors,
          lyricsIcons: display.icons ? detail?.lyricsIcons : undefined,
          backgroundColor: original ? '#14141c' : imported?.background ?? theme.background,
          primaryColor: original ? '#ffffff' : imported?.textPrimary ?? theme.colors.textPrimary,
          secondaryColor: original ? '#ffffff' : imported?.lyricHighlight ?? theme.colors.textPrimary,
          accentColor: original
            ? '#88bbff'
            : p.foliaColor === 'cover' && coverColor
              ? coverColor
              : imported?.accent ?? theme.colors.accent,
          fontStyle: detail?.fontStyle ?? 'sans',
          fontFamily: lyricFamily(p) || 'Microsoft YaHei',
          ...fonts.primary,
          animationIntensity: detail?.animationIntensity ?? 'normal'
        },
        subtitleTheme: fonts.secondary,
        isDaylight: !original && theme.mode === 'LIGHT',
        ...presentation,
        animateStyleSwitch,
        mixSession: overlap?.session,
        session: s.session,
        initialTime: handoffTime(),
        analysis,
      }
    })
    sent.current = { port, session: s.session, seed: song?.id, lines, captions }
  }, [
    port,
    p.style,
    wallpaper,
    relayActivity,
    animateStyleSwitch,
    overlap?.session,
    still,
    fps,
    limitStage,
    stageTimeout,
    exporting,
    p.lyricRenderScale,
    p.lyricAntialias,
    p.glowQuantize,
    p.language,
    p.uiFont,
    p.lyricFont,
    p.foliaColor,
    display,
    feedback,
    reduce,
    p.powerSave,
    stageProfile,
    p.tuneCharacter,
    p.tuneScene,
    p.tuneKeywordColors,
    p.tuneKeywords,
    coverColor,
    theme,
    song,
    lines,
    captions,
    placeholder,
    paused,
    stageDuration,
    roman,
    preview,
    studio,
    analysis,
    s.session,
  ])
  useEffect(() => {
    if (port && overlap) return bindOverlap(port, overlap)
  }, [port, overlap])
  const reader = useRef<ReturnType<typeof spectrumFrameScheduler.attachStage> | undefined>(undefined)
  useLayoutEffect(() => {
    if (!port) return
    const stage = reader.current = spectrumFrameScheduler.attachStage()
    return () => {
      stage.close()
      if (reader.current === stage) reader.current = undefined
    }
  }, [port])
  // 切换后立即发一次时钟锚点。只有独立运行的工作室需要窗口调度器继续提供合成帧。
  useLayoutEffect(() => {
    const stage = reader.current
    if (!port || activePort.current !== port || !stage) return
    const buffering = clock.session !== s.session || !!clock.buffering
    const mode = still || paused || buffering || exporting ? 'silent' : studio ? 'preview' : 'live'
    const publish = (timestamp: number, packet = clock) => {
      if (activePort.current !== port || reader.current !== stage) return
      const position = packet === clock ? time : packet.time
      const stageTime = stagePosition(position, placeholder?.duration, still, p.offset)
      const spectrum = stage.read({
        session: s.session, timestamp, mediaTime: studio ? timestamp / 1000 : position,
        spectrumFrameId: studio ? undefined : packet.spectrumFrameId,
        sampleRate: packet.sampleRate ?? (engine.sampleRate || 44100), bins: packet.bins,
        mode
      })
      if (!spectrum) return
      const { bins } = spectrum
      port.postMessage({
        session: s.session, buffering, time: stageTime, mediaTime: position, speed: p.speed, paused,
        sent: Date.now(), spectrum, bins, bands: levels(bins, spectrum.sampleRate),
        ...(previewDuration ? { previewDuration } : {})
      }, [bins.buffer])
    }
    const now = performance.now()
    if (mode === 'live' && !wallpaper) return stage.followClock(clock, now, publish)
    publish(now)
    if (mode === 'preview') return stage.followPreview(now, publish, supportsEarlyRedraw(p.style, fps))
  }, [port, clock, s.session, time, placeholder, p.offset, p.style, p.speed, paused, still, studio, wallpaper, exporting, previewDuration, fps])
  // 缺少 WebGL2 时不同请求都可能渲染 Partita，须按请求样式匹配确认，不能按回退画布匹配。
  const visible = typeof stageState === 'object' ? stageState : undefined
  const ready = visible?.mode === p.style ? visible : undefined
  // 延迟加载时旧画面仍在显示。滤色跟随可见画面，不能由尚未绘制的请求清空。
  const blend = display.background === 'host' && !exporting ? visible?.blend : undefined
  return (
    <iframe
      ref={stageFrame}
      className="folia"
      data-content={studio ? undefined : kind}
      data-stage-state={typeof stageState === 'string' ? stageState : ready ? 'ready' : 'loading'}
      data-stage-mode={ready?.mode}
      data-blend={blend}
      style={{ opacity: profile?.opacity ?? 1, mixBlendMode: wallpaper ? undefined : blend }}
      key={frameRevision}
      src={`light://folia/index.html?frame=${frameRevision}`}
      aria-label="Folia"
      tabIndex={-1}
      sandbox="allow-scripts allow-same-origin"
      onLoad={(e) => {
        const { port1, port2 } = new MessageChannel()
        window.clearTimeout(watchdog.current)
        activePort.current?.close()
        activePort.current = port1
        stageReady.current = false
        setStageState('loading')
        port1.addEventListener('message', ({ data }) => {
          if (activePort.current !== port1) return
          if (data?.stageStatus === 'loading') {
            if (requestedMode.current === data.mode && stageReady.current) return
            requestedMode.current = data.mode
            stageReady.current = false
            setStageState(previous => typeof previous === 'object' && previous.blend
              ? { blend: previous.blend } : 'loading')
            window.clearTimeout(watchdog.current)
            // 端口可跨多次切换复用。按本次舞台收到的渲染配置计时，不能沿用窗口初次加载时的状态。
            watchdog.current = window.setTimeout(() => {
              if (!stageReady.current) retryStage(port1, 'style-timeout')
            }, loadTimeout(data.mode, data.softwareStage === true))
          } else if (data?.stageStatus === 'ready') {
            if (requestedMode.current !== data.mode) return
            onPreviewFallback?.(data.rendered === data.mode ? '' : data.mode)
            stageReady.current = true
            requestedMode.current = data.mode
            recoveryAttempts.current = 0
            window.clearTimeout(watchdog.current)
            setStageState({ mode: data.mode, blend: stageBlend(data.blend) })
          } else if (data?.stageStatus === 'blend' && requestedMode.current === data.mode) {
            setStageState(previous => typeof previous === 'object' && previous.mode === data.mode
              ? { mode: previous.mode, blend: stageBlend(data.blend) } : previous)
          } else if (data?.stageStatus === 'error') {
            retryStage(port1, data.reason || 'unknown')
          }
        })
        port1.start()
        e.currentTarget.contentWindow?.postMessage('lightmusic-stage', 'light://folia', [port2])
        setPort(port1)
        watchdog.current = window.setTimeout(() => {
          if (!stageReady.current) retryStage(port1, 'timeout')
        }, stageTimeout)
      }}
    />
  )
}

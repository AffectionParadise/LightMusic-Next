// 轻音内置 Folia 渲染器的宿主（AGPL-3.0，见 resources/folia/LICENSE）。
import { Hints } from '../renderer/src/ui/Tooltip'
import { bindFont } from '../shared/registerFont'
import '../shared/fonts.css'
import React, { Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { CompanionCaptions } from './CompanionCaptions'
import { LyricRenderQualityGlobalContext } from '@/components/visualizer/renderQuality/lyricRenderQualityPin'
import { setGlobalVisualizerFrameRate } from '@/utils/frameRateLimiter'
import { setGlowBlurQuantized } from '@/utils/glowBlurQuantize'
import { motionValue } from 'framer-motion'
import { getBackgroundTunings, getVisualizerTuning } from '@/components/visualizer/tuningRegistry'
import Renderer from '@/components/visualizer/VisualizerRenderer'
import { findLatestActiveLineIndex } from '@/utils/appPlaybackHelpers'
import i18n from '@/i18n/config'
import { useEffectAssets } from './effectAssets'
import { embeddedContext, stageMode } from './graphics'
import { stageSelections } from './stageSelections'
import { stageFrameRate } from './foliumPacing'
import { setEmbeddedRate } from './embeddedFrames'
import { isSoftwarePlayback, setSoftwarePlayback } from './pixiPausedFrames'
import { samplingState, stageSampling } from './sampling'
import { receiveInk } from './handwriting'
import { setSnapshot } from './analysisSnapshot'
import { modPlayback } from './modPlayback'
import { readObsCss } from '../shared/obsAssets'
import { sceneHost } from './sceneHost'
import { foliumHost } from './foliumHost'
import { beginBeatFxTrack, setBeatFxEvents, setBeatFxLiveEffects, setBeatFxIntensities, stopBeatFx, tickBeatFx } from '@/services/beatFx/beatFxLive'
import { getVisualizerRegistryEntry } from '@/components/visualizer/registry'
import { useVisualizerSettingsStore } from '@/stores/useVisualizerSettingsStore'
import { stageBeatEffects } from './beatEffects'
import { songHandoff } from './songHandoff'
import { stagePulse } from './playbackClock'
import { stageClock } from './stageClock'
import { stageModules } from './stageModules'
import { weightedBass } from '../core/spectrumBeat'
import modules from 'virtual:folia-mods'
import '@/index.css'
import { ActiveMode, StageReady, StageErrorBoundary } from './stageStatus'
import { ownsStageBackground } from './stageBackground'

const currentTime = motionValue(0)
const modHost = modPlayback(() => currentTime.get())
const scenes = sceneHost()
// 只有同源 OBS 浏览器源提供这些样式属性。
const streamImages=(()=>{
  if(location.protocol!=='http:'||parent===window)return
  try {
    if(parent.location.origin===location.origin)return readObsCss(parent.getComputedStyle(parent.document.documentElement))
  }catch{ /* 其他嵌入环境保留自己的资源。 */ }
})()
if(streamImages?.background){
  const stage=document.getElementById('stage')
  stage.style.setProperty('background','center / cover no-repeat url("'+streamImages.background.url+'")','important')
}
let activeMod
const { sections, blendStages, stores, register, stages, hydrate } =
  stageModules(modules, modHost, scenes, mode => activeMod === mode)
const audioPower = motionValue(0)
const audioBands = {
  bass: motionValue(0),
  lowMid: motionValue(0),
  mid: motionValue(0),
  vocal: motionValue(0),
  treble: motionValue(0),
  spectrum: motionValue(new Uint8Array(0))
}
const modAudio = { audioPower, audioBands }
// 保持模组读取的五频段与原始总能量不变，内置舞台单独消费限幅后的视觉权重。
const visualBands = { ...audioBands, bass: motionValue(0) }
const visualPower = motionValue(0)

function Stage({ port }) {
  const [settings, configure] = useState(null)
  const [scene, showScene] = useState(null)
  const cinema = React.useRef(null)
  const latest = React.useRef(null)
  useEffect(() => scenes.connect(showScene), [])
  useEffect(() => {
    latest.current = settings
    if (settings) cinema.current?.update(settings)
  }, [settings])
  useEffect(() => {
    if (scene !== 'cinema' || !settings?.sceneHost) return
    let stopped = false
    const fail = () => {
      if (!stopped) scenes.fallback()
    }
    void import('./cinema').then(({ mountCinema }) => {
      if (!stopped) cinema.current = mountCinema(document.getElementById('stage'), latest.current, modAudio, fail,
        reflections => port.postMessage({ reflections }))
    }).catch(fail)
    return () => {
      stopped = true
      cinema.current?.dispose()
      cinema.current = null
    }
  }, [scene, settings?.sceneHost, port])
  const [index, setIndex] = useState(-1)
  const [drawnSelection, setDrawnSelection] = useState(-1)
  const [incoming, showIncoming] = useState(null)
  useEffect(() => {
    const overlap = songHandoff(motionValue, showIncoming)
    let relay = false, lastActivity = -Infinity
    let watchPointer = true
    const wake = (event) => {
      if (watchPointer && event.type !== 'keydown') {
        watchPointer = false
        port.postMessage({ stagePointer: performance.timeOrigin + event.timeStamp })
      }
      if (!relay || performance.now() - lastActivity < 120) return
      lastActivity = performance.now()
      port.postMessage({ activity: true })
    }
    const events = ['pointermove', 'pointerdown', 'keydown']
    window.addEventListener('message', embeddedContext)
    for (const event of events) window.addEventListener(event, wake, true)
    let still = false,
      song,
      lastIndex = -1,
      currentMode,
      selection = 0,
      renderedMode,
      analysisSession,
      analysis,
      beatClock = false,
      captions = null,
      lines = []
    const pulse = stagePulse()
    const appliedSampling = samplingState()
    const applyFrameRate = stageFrameRate(setGlobalVisualizerFrameRate)
    let applied
    const clock = stageClock((session, time, heard, playing) => {
      const synced = playing && !document.hidden
      if (beatClock) tickBeatFx(synced ? { currentTime: heard } : null)
      const weight = pulse(performance.now(), session, heard, synced ? analysis : undefined)
      const bass = weightedBass(audioBands.bass.get() / 255, weight) * 255
      visualBands.bass.set(bass)
      visualPower.set((bass + audioBands.lowMid.get()) / 2)
      // 歌词时钟监听器同步使用本帧能量绘制。
      currentTime.set(time)
      const next = findLatestActiveLineIndex(lines, time)
      if (next !== lastIndex) {
        lastIndex = next
        setIndex(next)
      }
    })
    // 视口高度变动可能不改变宿主上报的占位。不要让上次开合的过渡延迟本帧的字幕适配。
    const resizeCaptions = () => document.documentElement.removeAttribute('data-caption-motion')
    window.addEventListener('resize', resizeCaptions)
    const receive = (data) => {
      if (Number.isFinite(data.captionInset)) {
        const root = document.documentElement
        root.style.setProperty('--caption-inset', Math.max(0, data.captionInset) + 'px')
        const top = Number.isFinite(data.captionTop) ? Math.max(0, data.captionTop) : 0
        root.style.setProperty('--caption-top', top + 'px')
        root.toggleAttribute('data-caption-tools', !!data.captionTools)
        root.toggleAttribute('data-caption-motion', !!data.captionMotion)
        return
      }
      if (data.sampleProbe) {
        const { ssaa = 'off', msaa = 'off' } = document.documentElement.dataset
        const visible = [...document.querySelectorAll('canvas')].filter(c => c.clientWidth && c.clientHeight)
        const largest = visible.sort((a,b) => b.width * b.height - a.width * a.height)[0]
        port.postMessage({ samplingReport: {
          folium: foliumHost.report(),
          ssaa, msaa, ratio: window.devicePixelRatio, smooth: applied?.smooth !== false,
          width: largest?.width || 0, height: largest?.height || 0
        } })
        return
      }
      if ('overlap' in data) return overlap.receive(data.overlap)
      if (data.watchPointer) {
        watchPointer = true
        return
      }
      if (data.strokes || typeof data.strokeMode === 'boolean') return receiveInk(port, data)
      if (data.config) {
        const {
          language,
          captions: replacement,
          fontKey,
          wallpaper,
          hostBackground,
          softwareStage,
          relayActivity,
          profile = {},
          frameLimit,
          quantize,
          renderScale,
          antialias,
          sampling, exporting, session, initialTime,
          ...props
        } = data.config
        relay = !!relayActivity
        // 仅限当前沙箱的帧率，不影响宿主界面和音频时钟。
        still = !!props.staticMode
        const software = !!softwareStage && !exporting && !props.isPreviewMode && !wallpaper
        setSoftwarePlayback(software)
        applyFrameRate(frameLimit)
        setEmbeddedRate(frameLimit, still || props.paused, !!props.isPreviewMode)
        setGlowBlurQuantized(!!quantize)
        applied = appliedSampling(sampling, props.mode, exporting)
        props.samplingKey = stageSampling(applied, renderScale, software)
        props.quality = { scale: renderScale ?? 1, antialias: applied.msaa ? 'on' : antialias ?? 'auto' }
        const requested = props.mode
        const pausedLyrics = software && props.paused && !still && requested === currentMode &&
          props.lines !== undefined && song === props.seed && analysisSession === session
        if (requested !== currentMode) {
          currentMode = requested
          selection++
          port.postMessage({ stageStatus: 'loading', mode: requested, softwareStage: !!softwareStage })
          renderedMode = stageMode(requested, software)
        }
        // 编辑参数期间仍保留偏好及配置，返回所选样式时复查。
        props.requested = requested
        // 快速切换 A → B → A 可能在 B 挂载前打断加载。原画布仍有效，新选择也须单独确认。
        props.selection = selection
        const mode = props.mode = renderedMode
        // 玻璃视窗的封面和频谱随已提交的播放会话交接。素材加载期间旧画布不能读取新会话的音频。
        if (mode === 'mod:lizi-581-spatial-glass:stage' && !still && !exporting && session !== undefined)
          props.glassPlayback = { session, coverUrl: props.coverUrl }
        foliumHost.configure({
          session, mode, paused: !!props.paused, staticMode: still,
          preview: !!props.isPreviewMode, exporting: !!exporting, frameLimit: Number(frameLimit) || 0
        })
        if (props.subtitleTheme) {
          const { fontStyle, fontWeight, fontFamily, fontFamilyStack } = props.subtitleTheme
          props.subtitleTheme = { ...props.theme, fontStyle, fontWeight, fontFamily, fontFamilyStack }
        }
        for (const bg of getBackgroundTunings()) {
          const custom = props.background?.[bg.mode]?.tuning
          if (custom) props.background[bg.mode] = { tuning: bg.storage.read(custom) }
        }
        if (mode.startsWith('mod:') || mode === 'sonnet') hydrate(mode, profile)
        const adapter = getVisualizerTuning(mode)
        if (adapter?.storage)
          props.visualizerTunings = {
            [mode]: adapter.storage.read(
              mode === 'tune' ? props.visualizerTunings.tune : profile.tuning || {}
            )
          }
        // 绘光的光照和雾层即使在低帧率时也需要多次离屏绘制。只降低软件播放页的临时预算。
        if (software && mode === 'lumiere' && props.visualizerTunings?.lumiere) {
          props.visualizerTunings = {
            ...props.visualizerTunings,
            lumiere: {
              ...props.visualizerTunings.lumiere,
              render: { scale: 'global', antialias: 'global' },
              renderQuality: 'low', bloom: 0, textBloom: 0
            }
          }
        }
        // 软件光栅化时花火的全屏辉光与暂停定位争用同一绘制队列。保留烟花、原词与字幕，
        // 只在本次舞台下调环境粒子和辉光预算，不能回写用户调校或改变导出画质。
        if (softwareStage && mode === 'hanabi' && !exporting && props.visualizerTunings?.hanabi) {
          props.visualizerTunings = {
            ...props.visualizerTunings,
            hanabi: {
              ...props.visualizerTunings.hanabi,
              render: { scale: 'global', antialias: 'global' },
              renderQuality: 'low', bloom: 0, chorusBloom: 0
            }
          }
        }
        // 町景的自动降档只统计连续播放帧。暂停定位也会渲染阴影和倒影，
        // 软件后端直接沿用低分辨率并关闭额外的离屏绘制，保留场景和歌词本身。
        if (software && mode === 'machi' && props.visualizerTunings?.machi) {
          const scene = props.visualizerTunings.machi
          props.visualizerTunings = {
            ...props.visualizerTunings,
            machi: {
              ...scene,
              quality: {
                ...scene.quality, renderScale: 'global', antialias: 'global',
                shadows: 'off', reflections: 'off', glow: false
              }
            }
          }
        }
        props.lyricsFontScale = profile.scale ?? 1
        props.visualizerOpacity = 1
        if (analysisSession !== session || song !== props.seed) {
          lines = []
          captions = null
          lastIndex = -1
          setIndex(-1)
          song = props.seed
        }
        analysisSession = session
        analysis = still || exporting ? undefined : props.analysis
        delete props.analysis
        const { key, events } = setSnapshot(analysis)
        activeMod = modules.has(mode) ? mode : undefined
        scenes.update(activeMod, !!props.sceneHost, !!props.cinema?.enabled, language === 'en')
        props.frameLimit = Number(frameLimit) || 0
        const entry = mode.startsWith('mod:') ? undefined : getVisualizerRegistryEntry(mode)
        // 播放器已在外层绘制底图。内层不重复绘制，但要让模组区分正常播放和透明导出。
        if (hostBackground && activeMod && !exporting)
          props.background = { ...props.background, lightMusicHost: true }
        else if (hostBackground && ownsStageBackground(entry, props.visualizerTunings))
          props.background = { ...props.background, transparent: false }
        modHost.update(activeMod ? props : undefined, analysis, { key, events })
        if (!entry?.followsSongHandoff || !props.animateStyleSwitch || still || props.paused || wallpaper)
          props.mixSession = undefined
        overlap.configure(props.mixSession)
        const shown = entry?.beatEffectOnScreen
        const { strengths, clockStrength, active } = stageBeatEffects(
          entry?.beatEffects, analysis, profile.beatEffects,
          shown && (id => shown(id, props.visualizerTunings ?? {}, !!props.background?.transparent))
        )
        // 街景在读取鼓点前还会检查全局模式。只消费本次传入的分析，避免另起分析任务。
        // 自动降级也需要知道宿主帧率上限，防止把预期的帧间隔当作设备变慢。
        const smartMode = active ? 'cached' : 'off'
        const rate = props.frameLimit > 0 ? props.frameLimit : 'off'
        const settings = useVisualizerSettingsStore.getState()
        if (settings.smartBeat.mode !== smartMode || settings.visualizerFrameRate !== rate)
          useVisualizerSettingsStore.setState({
            smartBeat: { ...settings.smartBeat, mode: smartMode },
            visualizerFrameRate: rate
          })
        beatClock = active
        setBeatFxLiveEffects(strengths)
        setBeatFxIntensities(clockStrength, clockStrength)
        if (beatClock) {
          beginBeatFxTrack(key)
          // 没有节拍的曲目也需要可听播放时钟来同步分轨。
          setBeatFxEvents(key, clockStrength > 0 ? events : [], 'beat_this')
        } else stopBeatFx()
        bindFont('stage', fontKey || 'system')
        if (i18n.language !== language) void i18n.changeLanguage(language)
        // 配置和时钟共用有序端口。保留本次挂载的时间轴，直到播放器明确替换，包括传入空数组。
        if (props.lines !== undefined) captions = replacement ?? null
        props.captions = captions
        // 米偌互换需要原始译文，即使底部字幕已关闭也不能由上游再绘制一份。
        if (captions || (mode === 'miro' && props.visualizerTunings?.miro?.swapTranslation))
          props.hideTranslationSubtitle = true
        props.lines ??= lines
        lines = props.lines
        // 壁纸在渲染器就绪后立即切换。加载期间保持当前画布，跨 Folium 模组时同样处理。
        // 同曲暂停换词不会再收到连续播放帧。在交接新时间轴的消息内一起提交文字与行号。
        if (pausedLyrics) {
          flushSync(() => {
            configure(props)
            clock.configure(session, still, software, initialTime)
          })
          return
        }
        if (wallpaper || props.animateStyleSwitch) React.startTransition(() => configure(props))
        else configure(props)
        clock.configure(session, still, software, initialTime)
      } else {
        if (!clock.accepts(data)) return
        // 旧端口只发送字节频段，不为它启动分析器。新端口在写入任一舞台信号前核对帧归属。
        if (data.spectrum) {
          const transitMs = data.sent === undefined ? 0 : Date.now() - data.sent
          if (data.session !== data.spectrum.session ||
              !foliumHost.accept(data.spectrum, transitMs, clock.signalTime(data))) return
        }
        if (data.bins) {
          audioBands.spectrum.set(data.bins)
          for (const key in data.bands) audioBands[key].set(data.bands[key])
          audioPower.set((data.bands.bass + data.bands.lowMid) / 2)
        }
        if (isSoftwarePlayback() && !still && data.paused && data.time !== currentTime.get())
          flushSync(() => clock.receive(data))
        else clock.receive(data)
      }
    }
    const selections = stageSelections(config => receive({ config }))
    port.onmessage = ({ data }) => {
      if (data.config) selections.select(data.config)
      else receive(data)
    }
    return () => {
      selections.cancel()
      window.removeEventListener('resize', resizeCaptions)
      window.removeEventListener('message', embeddedContext)
      for (const event of events) window.removeEventListener(event, wake, true)
      port.onmessage = null
      clock.close()
      setGlobalVisualizerFrameRate('off')
      setSnapshot()
      foliumHost.close()
      activeMod = undefined
      modHost.update()
      setBeatFxLiveEffects({})
      stopBeatFx()
      port.close()
    }
  }, [port])
  const assets = useEffectAssets(settings?.mode)
  if (!settings) return null
  const { quality, requested, selection, mixSession, samplingKey, captions, stageTimeout, ...visualProps } = settings
  const streamProps={}
  if(streamImages){
    const {background,portrait,avatars,emojis}=streamImages
    if(background)streamProps.background={...visualProps.background,customImage:background}
    if(settings.mode==='monet'&&portrait)streamProps.monetPortraitImage=portrait
    if(settings.mode==='cappella'){
      if(avatars.length)streamProps.cappellaCustomAvatarImages=avatars
      if(emojis.length)streamProps.cappellaCustomEmojiImages=emojis
    }
  }
  for (const key of ['sceneHost','cinema','calmScene','lowScene','frameLimit']) delete visualProps[key]
  const Visualizer = stages.get(settings.mode) || Renderer
  const marker = (mode) => mode === settings.mode ? (
    <>
      <ActiveMode mode={mode} scale={settings.lyricsFontScale} />
      <StageReady key={selection} port={port} mode={requested} rendered={mode} timeout={stageTimeout}
        selection={selection} onDraw={setDrawnSelection} followBlend={blendStages.has(mode)} />
    </>
  ) : <ActiveMode mode={mode} />
  return (
    <LyricRenderQualityGlobalContext.Provider value={quality}>
      <StageErrorBoundary key={samplingKey} port={port} mode={requested}>
        <Suspense fallback={null}>
          <Visualizer
            stageMarker={marker}
            {...visualProps}
            {...assets}
            {...streamProps}
            songHandoff={incoming && incoming.session === mixSession ? incoming.song : null}
            currentTime={currentTime}
            currentLineIndex={index}
            audioPower={visualPower}
            audioBands={visualBands}
            showText
            isPlayerChromeHidden
            showHarmonySubtitle={settings.showHarmonySubtitle ?? true}
            harmonySubtitleBackground={settings.harmonySubtitleBackground ?? true}
            showSubtitleTranslation={!settings.hideTranslationSubtitle}
            subtitleOverlayBackground={settings.subtitleOverlayBackground ?? true}
            subtitleUpcomingLyricsBlur={settings.subtitleUpcomingLyricsBlur ?? true}
            staticLineIndex={settings.staticMode ? index : undefined}
          />
          {captions && drawnSelection === selection &&
            <CompanionCaptions settings={settings} index={index} clock={currentTime} />}
        </Suspense>
      </StageErrorBoundary>
    </LyricRenderQualityGlobalContext.Provider>
  )
}

function connect(event) {
  if (event.source !== parent || event.data !== 'lightmusic-stage' || !event.ports[0]) return
  window.removeEventListener('message', connect)
  const port = event.ports[0]
  // 布局更新独立于配置编辑和播放时钟。
  port.addEventListener('message', (e) => {
    if (typeof e.data?.hintRegions !== 'string') return
    e.stopImmediatePropagation()
    document.documentElement.dataset.hintRegions = e.data.hintRegions
  })
  const root = createRoot(document.getElementById('stage'))
  if (location.hash === '#benchmark') {
    port.onmessage = async ({ data }) => {
      port.onmessage = null
      try {
        const { Benchmark } = await import('./Benchmark.jsx')
        root.render(<Benchmark port={port} config={data} />)
      } catch {
        port.postMessage({ failed: true })
      }
    }
    return
  }
  if (location.hash === '#controls') {
    port.onmessage = async ({ data }) => {
      // 首条消息负责初始化面板，挂载后由选色器和提示区域分别处理回复。
      port.onmessage = null
      const { mode, profile, language } = data
      try {
        await i18n.changeLanguage(language)
        // 分组与窗口标题、通用画面卡区分开，保留样式列表中的原名。
        i18n.addResource(language, 'translation', 'options.miroSection',
          language === 'en' ? 'Background and lyrics' : '背景与歌词')
        if (language !== 'en') i18n.addResource(language, 'translation', 'options.hanabiStageSection', '舞台')
        hydrate(mode, profile)
        if (modules.has(mode)) await register(mode, ...modules.get(mode))
        const { Inspector } = await import('./Inspector.jsx')
        root.render(<Inspector {...data} port={port} store={stores.get(mode)} section={sections.get(mode)} hydrate={hydrate} />)
      } catch (e) {
        console.error(e)
        port.postMessage({ failed: true })
      }
    }
    return
  }
  root.render(
    <>
      <Stage port={port} />
      <Hints />
    </>
  )
}
window.addEventListener('message', connect)

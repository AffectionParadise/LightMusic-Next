// 轻音内置 Folia 渲染器的宿主（AGPL-3.0，见 resources/folia/LICENSE）。
import { Hints } from '../renderer/src/ui/Tooltip'
import { bindFont } from '../shared/registerFont'
import '../shared/fonts.css'
import React, { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { LyricRenderQualityGlobalContext } from '@/components/visualizer/renderQuality/lyricRenderQualityPin'
import { setGlobalVisualizerFrameRate } from '@/utils/frameRateLimiter'
import { setGlowBlurQuantized } from '@/utils/glowBlurQuantize'
import { motionValue } from 'framer-motion'
import { hydrateFoliumParamsForExport, createFoliumParamAccess } from '@/mods/params/paramStore'
import { sanitizeFoliumParams } from '@/mods/params/params'
import { getBackgroundTunings, getVisualizerTuning } from '@/components/visualizer/tuningRegistry'
import Renderer from '@/components/visualizer/VisualizerRenderer'
import { findLatestActiveLineIndex } from '@/utils/appPlaybackHelpers'
import i18n from '@/i18n/config'
import { useEffectAssets } from './effectAssets'
import { stageMode } from './graphics'
import { scaleTarget } from './scaleTarget'
import { stageSelections } from './stageSelections'
import { setEmbeddedRate } from './embeddedFrames'
import { samplingState, stageSampling } from './sampling'
import { receiveInk } from './handwriting'
import { setSnapshot } from './analysisSnapshot'
import { modPlayback } from './modPlayback'
import { readObsCss } from '../shared/obsAssets'
import { sceneHost } from './sceneHost'
import { modStorage } from './modStorage'
import { createFoliumAudio } from '@/mods/folium/audio'
import { beginBeatFxTrack, setBeatFxEvents, setBeatFxLiveEffects, setBeatFxIntensities, stopBeatFx, tickBeatFx } from '@/services/beatFx/beatFxLive'
import { getVisualizerRegistryEntry } from '@/components/visualizer/registry'
import { useVisualizerSettingsStore } from '@/stores/useVisualizerSettingsStore'
import { stageBeatEffects } from './beatEffects'
import { songHandoff } from './songHandoff'
import { beatLevel, canPredict, predictionLimit } from './playbackClock'
import modules from 'virtual:folia-mods'
import { tuningsRegistry } from '@/mods/folium/registries/tunings'
import activateK3 from '../../third-party/folia/mods/extensions/k3panel/client.mjs'
import '@/index.css'

// 已注册效果可使用各自声明的存储。此文档不提供主进程桥、音源接口或文件系统。
const sections = new Map()
const stores = new Map()
async function register(mode, id, load, allowed, canChangeScene) {
  const [{ default: activate }, { visualizersRegistry }, helpers] = await Promise.all([
    load(),
    import('@/mods/folium/registries/visualizers'),
    import('@/mods/folium/sharedHelpers')
  ])
  const store = modStorage(id, allowed)
  if (allowed) stores.set(mode, store)
  const noop = () => {}
  const playback = modHost.service(mode)
  const scene = scenes.service(mode, id, canChangeScene)
  await activate({
    env: { context: 'export' },
    ...playback,
    visualizer: scene.visualizer,
    events: Object.freeze({
      on: (name, handler) => name === 'visualizer.sceneChanged' ? scene.on(handler) : playback.events.on(name, handler)
    }),
    audio: createFoliumAudio(() => activeMod === mode ? modAudio : silentAudio),
    log: console,
    storage: store.data.api,
    cache: store.cache.api,
    registries: {
      visualizers: { register: (def) => visualizersRegistry.register(id, def) },
      commands: { register: () => noop },
      settingsSections: {
        register: ({ settings }) => {
          // 离线舞台不开放远程服务、密钥和后台预取。
          const fields =
            id === 'huajian'
              ? settings.filter((item) => ['motion', 'particles'].includes(item.key))
              : settings.filter((item) => item.type !== 'secret')
          const access = createFoliumParamAccess('section:' + mode, sanitizeFoliumParams(fields, id))
          sections.set(mode, access)
          return {
            settings: {
              ...access,
              get: () => ({ ...access.get(), ...(id === 'huajian' ? { ai: false, prefetch: false } : {}) })
            }
          }
        }
      }
    },
    theme: helpers.FOLIUM_THEME_HELPERS,
    lyrics: helpers.FOLIUM_LYRICS_HELPERS
  })
  return { default: Renderer }
}
const stages = new Map([...modules].map(([mode, args]) => [mode, lazy(() => register(mode, ...args))]))
// K3Panel 1.0.1 使用 params，Folia 0.8.6 使用 settings。
// 隔离舞台仅向该插件开放数值调节注册表。
let sonnetScope
function registerK3() {
  activateK3({ registries: { tunings: { register(def) {
    const { id } = tuningsRegistry.register('k3panel', { ...def, settings: def.params })
    sonnetScope = 'tuning:' + id
  } } } })
}
// 旧版轻音配置用绝对百分比表示垂直原点。
function motionOptions(mode, values = {}) {
  if (!mode.startsWith('mod:lyrics-motion-') || !Number.isFinite(values.offset) || values.vertical != null) return values
  const { offset, ...current } = values
  return { ...current, vertical: Math.min(20, Math.max(-20, offset - 45)) }
}
function hydrate(mode, profile) {
  if (mode === 'sonnet') {
    if (!sonnetScope) registerK3()
    hydrateFoliumParamsForExport({ [sonnetScope]: profile.section || {} })
    return
  }
  hydrateFoliumParamsForExport({
    ['visualizer:' + mode.slice(4)]: motionOptions(mode, profile.params),
    ['section:' + mode]: profile.section || {}
  })
}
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
const silentAudio = {}

// 只公开已提交的渲染器，等待 Suspense 加载的模式尚未生效。
function ActiveMode({ mode, scale }) {
  React.useLayoutEffect(() => {
    // 新渲染器延迟加载时保留原画面。
    if (scale === undefined) return
    const root = document.getElementById('stage')
    if (scale !== 1 && scaleTarget(mode) === 'stage')
      root.style.setProperty('--lm-stage-zoom', String(scale))
    else root.style.removeProperty('--lm-stage-zoom')
  }, [mode, scale])
  React.useLayoutEffect(() => {
    const root = document.getElementById('stage')
    root.dataset.mode = mode
    return () => { delete root.dataset.mode }
  }, [mode])
  return null
}

// 样式表或渲染器加载失败会使内嵌帧保持连接却无内容。向宿主报告具体状态以便重建沙箱。
function StageReady({ port, mode, rendered }) {
  useEffect(() => {
    let cancelled = false
    let frame = 0
    let attempts = 0
    // 着色器编译由驱动调度，若按帧计时，240 Hz 屏幕仅有 750 毫秒。需在父级五秒超时前留出恢复时间。
    const drawDeadline = performance.now() + 4200
    const check = () => {
      if (cancelled) return
      const root = document.getElementById('stage')
      const links = [...document.querySelectorAll('link[rel="stylesheet"]')]
      let stylesReady = links.length > 0
      try {
        stylesReady &&= links.every((link) => !!link.sheet)
      } catch {
        stylesReady = false
      }
      if (!stylesReady) {
        if (attempts++ < 180) frame = requestAnimationFrame(check)
        else port.postMessage({ stageStatus: 'error', reason: 'stylesheet', mode })
        return
      }
      const preparing = root?.querySelector('[data-folia-initializing]:not([inert] *)')
      if (preparing) {
        if (performance.now() < drawDeadline) frame = requestAnimationFrame(check)
        else port.postMessage({ stageStatus: 'error', reason: 'renderer', mode })
        return
      }
      if (!root?.childElementCount) {
        if (attempts++ < 180) frame = requestAnimationFrame(check)
        else port.postMessage({ stageStatus: 'error', reason: 'renderer', mode })
        return
      }
      port.postMessage({ stageStatus: 'ready', mode, rendered })
    }
    frame = requestAnimationFrame(check)
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
    }
  }, [port, mode, rendered])
  return null
}

class StageErrorBoundary extends React.Component {
  state = { failed: false, mode: this.props.mode }
  static getDerivedStateFromProps(props, state) {
    return state.mode !== props.mode ? { failed: false, mode: props.mode } : null
  }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error) {
    console.error('Folia stage renderer failed', error)
    this.props.port.postMessage({ stageStatus: 'error', reason: 'renderer', mode: this.props.mode })
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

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
    for (const event of events) window.addEventListener(event, wake, true)
    let clock,
      frame,
      staticTimer,
      anchor = 0,
      position = 0,
      advancing = false,
      still = false,
      lastIndex = -1,
      currentMode,
      selection = 0,
      renderedMode,
      rawBass = 0,
      rawPower = 0,
      analysis,
      beatClock = false,
      lines = []
    const beatCursor = { index: -1 }
    const appliedSampling = samplingState()
    let applied
    // 设置预览自行循环播放，帧间到达的频谱包不能将预览拉回上次采样位置。
    const previewTime = () =>
      (position + (clock.paused ? 0 : (performance.now() - anchor) / 1000)) % clock.previewDuration
    function tick() {
      if (!clock) return
      const elapsed =
        clock.previewDuration || still || !advancing
          ? 0
          : Math.max(0, Math.min(predictionLimit, (Date.now() - clock.sent) / 1000))
      const time = clock.previewDuration ? previewTime() : clock.time + elapsed * clock.speed
      const heard = (clock.mediaTime ?? clock.time) + elapsed * clock.speed
      if (beatClock) tickBeatFx(advancing && !still && !clock.previewDuration ? { currentTime: heard } : null)
      const level = analysis?.beatTimes?.length && advancing && !still && !clock.previewDuration
        ? beatLevel(analysis.beatTimes, heard, beatCursor)
        : 0
      audioPower.set(Math.max(rawPower, level * 0.9))
      audioBands.bass.set(Math.max(rawBass, level))
      // 歌词时钟监听器同步使用本帧能量绘制。
      currentTime.set(time)
      const next = findLatestActiveLineIndex(lines, time)
      if (next !== lastIndex) {
        lastIndex = next
        setIndex(next)
      }
      if (!still && elapsed < predictionLimit && advancing) frame = requestAnimationFrame(tick)
      if (clock.previewDuration && still && !clock.paused) staticTimer = setTimeout(tick, 125)
    }
    const receive = (data) => {
      if (data.sampleProbe) {
        const { ssaa = 'off', msaa = 'off' } = document.documentElement.dataset
        const visible = [...document.querySelectorAll('canvas')].filter(c => c.clientWidth && c.clientHeight)
        const largest = visible.sort((a,b) => b.width * b.height - a.width * a.height)[0]
        port.postMessage({ samplingReport: {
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
          fontKey,
          wallpaper,
          relayActivity,
          profile = {},
          frameLimit,
          quantize,
          renderScale,
          antialias,
          sampling, exporting,
          ...props
        } = data.config
        relay = !!relayActivity
        // 仅限当前沙箱的帧率，不影响宿主界面和音频时钟。
        still = !!props.staticMode
        setGlobalVisualizerFrameRate(frameLimit || 'off')
        setEmbeddedRate(frameLimit, still || props.paused)
        setGlowBlurQuantized(!!quantize)
        applied = appliedSampling(sampling, props.mode, exporting)
        props.samplingKey = stageSampling(applied, renderScale)
        props.quality = { scale: renderScale ?? 1, antialias: applied.msaa ? 'on' : antialias ?? 'auto' }
        const requested = props.mode
        if (requested !== currentMode) {
          currentMode = requested
          selection++
          port.postMessage({ stageStatus: 'loading', mode: requested })
          renderedMode = stageMode(requested)
        }
        // 编辑参数期间仍保留偏好及配置，返回所选样式时复查。
        props.requested = requested
        // 快速切换 A → B → A 可能在 B 挂载前打断加载。原画布仍有效，新选择也须单独确认。
        props.selection = selection
        const mode = props.mode = renderedMode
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
        props.lyricsFontScale = profile.scale ?? 1
        props.visualizerOpacity = 1
        analysis = still ? undefined : props.analysis
        delete props.analysis
        const { key, events } = setSnapshot(analysis)
        activeMod = modules.has(mode) ? mode : undefined
        scenes.update(activeMod, !!props.sceneHost, !!props.cinema?.enabled, language === 'en')
        props.frameLimit = Number(frameLimit) || 0
        modHost.update(activeMod ? props : undefined, analysis, { key, events })
        const entry = mode.startsWith('mod:') ? undefined : getVisualizerRegistryEntry(mode)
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
        beatCursor.index = -1
        bindFont('stage', fontKey || 'system')
        if (i18n.language !== language) void i18n.changeLanguage(language)
        // 配置和时钟共用有序端口。保留本次挂载的时间轴，直到播放器明确替换，包括传入空数组。
        props.lines ??= lines
        lines = props.lines
        // 壁纸在渲染器就绪后立即切换。加载期间保持当前画布，跨 Folium 模组时同样处理。
        if (wallpaper || props.animateStyleSwitch) React.startTransition(() => configure(props))
        else configure(props)
      } else {
        if (data.bins) {
          audioBands.spectrum.set(data.bins)
          for (const key in data.bands) if (key !== 'bass') audioBands[key].set(data.bands[key])
          rawBass = data.bands.bass
          rawPower = (rawBass + data.bands.lowMid) / 2
        }
        if (data.previewDuration) {
          const samePreview = clock?.previewDuration === data.previewDuration &&
            clock.session === data.session && clock.time === data.time
          if (samePreview && clock.paused === data.paused) return
          position = samePreview ? previewTime() : data.time
          anchor = performance.now()
          advancing = !data.paused
        } else advancing = canPredict(clock, data)
        clock = data
      }
      cancelAnimationFrame(frame)
      clearTimeout(staticTimer)
      tick()
    }
    const selections = stageSelections(config => receive({ config }))
    port.onmessage = ({ data }) => {
      if (data.config) selections.select(data.config)
      else receive(data)
    }
    return () => {
      selections.cancel()
      for (const event of events) window.removeEventListener(event, wake, true)
      cancelAnimationFrame(frame)
      clearTimeout(staticTimer)
      setGlobalVisualizerFrameRate('off')
      setSnapshot()
      activeMod = undefined
      modHost.update()
      setBeatFxLiveEffects({})
      stopBeatFx()
      port.close()
    }
  }, [port])
  const assets = useEffectAssets(settings?.mode)
  if (!settings) return null
  const { quality, requested, selection, mixSession, samplingKey, ...visualProps } = settings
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
      <StageReady key={selection} port={port} mode={requested} rendered={mode} />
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
            audioPower={audioPower}
            audioBands={audioBands}
            showText
            isPlayerChromeHidden
            showHarmonySubtitle={settings.showHarmonySubtitle ?? true}
            harmonySubtitleBackground={settings.harmonySubtitleBackground ?? true}
            showSubtitleTranslation
            subtitleOverlayBackground={settings.subtitleOverlayBackground ?? true}
            subtitleUpcomingLyricsBlur={settings.subtitleUpcomingLyricsBlur ?? true}
            staticLineIndex={settings.staticMode ? index : undefined}
          />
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
        i18n.addResource(
          language,
          'translation',
          'options.modVisualizerSettingsReset',
          language === 'en' ? 'Reset this group' : '重置本组参数'
        )
        // 固定页脚已统一说明各组的预览与保存操作。
        i18n.addResource(language, 'translation', 'options.modVisualizerSettingsDesc', '')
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

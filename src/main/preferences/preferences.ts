import { validRegularAppearance } from '../../shared/regularAppearance'
import { validFoliaDisplay } from '../../shared/foliaPresentation'
import { validMixMirror } from '../../core/autoMix'
import { barStyles, cardMaterials, type CardMaterial } from '../../shared/appearance'
import { validDesktop } from '../../shared/desktop'
import {validGraphics} from '../../shared/graphics'
import { validRecording } from '../../shared/developer'
import {effectProfiles} from '../../shared/effectProfiles'
import { tuneCharacters, tuneScenes } from '../../shared/tune'
import { audioLevels } from '../../shared/quality'
import { windowPresets } from '../../core/layout'
import { fontFamily } from '../../shared/fonts'
import { videoLimits } from '../../shared/sources'
import { miniEdges, miniLimits } from '../../core/mini'
import { maxGlassTint, windowOptionValid } from '../../shared/windowOptions'
import { sorts } from '../../core/lists'
import { endpointId, sampleRates, depths } from '../../shared/output'
import { parseSpectrumId, spectrumRates } from '../../core/spectrum'
import { validListeningKey } from '../../shared/listening'
import { validCurve, curves, limits as effectLimits, type CurveName } from '../../shared/effects'
import { viperModes } from '../../shared/viper'
import { validDdcId } from '../../shared/ddc'
import { validProxy } from '../../shared/keys'
import { applyCommandKeys, migrateShortcutPrefs } from '../../shared/commandKeys'
import { sourceManifest } from '../../shared/sources'
import { defaults, type Prefs } from '../../shared/model'
import { validFillOrder } from '../../shared/fillOrder'
import { interactionOptions, validInteractionOption } from '../../shared/interactionOptions'
import { validPlayerChoice } from '../../shared/playerChoices'
import { readReminder } from '../../shared/update'
import catalog from '../../shared/catalog.json'

// 仅转换保存副本中的已停用材质，实时命令仍按严格列表校验。
const previousCards: Record<string, CardMaterial> = {
  mist: 'frosted', paper: 'frosted', linen: 'frosted', grid: 'frosted', groove: 'frosted',
  glass: 'liquid', dawn: 'aurora', plain: 'solid'
}
export function migrateCardMaterial(settings: Record<string, unknown>) {
  const value = settings.cardMaterial
  if (typeof value === 'string' && Object.hasOwn(previousCards, value))
    settings.cardMaterial = previousCards[value]
}

// 仅迁移完整的已保存曲库。常规实时设置补丁（如只切换总开关）不得改变调音。
export function restorePreferences(prefs: Prefs, data: unknown) {
  if (!data || typeof data !== 'object') return
  const saved = migrateShortcutPrefs(data)
  migrateCardMaterial(saved)
  update(prefs, saved)
  if ('viperReference' in data || !('viperEnabled' in data)) return
  // 避免现有活动效果链出现 6 dB 干声突变或音色平衡变化。
  if (prefs.viperEnabled || prefs.viperVerb) prefs.viperReference = false
  else if (prefs.viperReference && 'viperDry' in data && typeof data.viperDry === 'number' && Number.isFinite(data.viperDry))
    prefs.viperDry /= 2
}

export function update(prefs: Prefs, data: unknown) {
  if (!data || typeof data !== 'object') return
  if (typeof Reflect.get(data, 'clearOnExit') === 'boolean' && !('cachePolicy' in data))
    prefs.cachePolicy = Reflect.get(data, 'clearOnExit') ? 'exit' : 'trim'
  const limits: Partial<Record<keyof Prefs, number[]>> = {
    uiZoomStep: [50, 150],
    ...miniLimits,
    scratchPosition: [0, 100],
    glassTint: [0, maxGlassTint],
    cardTint: [0, 2],
    barGlass: [0, 2],
    mvQuality: [240, 2160],
    mvDownloadQuality: [240, 2160],
    ...effectLimits,
    connectionRetries: [0, 5],
    seekStep: [1, 60],
    videoSeek: [1, 60],
    skipLimit: [1, 20],
    resampleQuality: [0, 10],
    fixedVolume: [0, 1],
    videoHideMs: [0, 15000],
    wheelStep: [40, 600],
    mediaTimeout: [3, 120],
    mixThreads: [1, 8],
    mixMax: [8, 60],
    mixRoll: [0, 100],
    mixDeviation: [1, 12],
    crossfadeSeconds: [1, 12],
    pauseFadeMs: [20, 1000],
    resumeFadeMs: [20, 1000],
    stopFadeMs: [50, 2000],
    bufferMiB: [1, 64],
    bufferSeconds: [0, 30],
    preloadSeconds: [5, 90],
    pageSize: [10, 50],
    commentPageSize: [10, 50],
    videoSpeed: [0.5, 2],
    videoVolume: [0, 1],
    subtitleOffset: [-30, 30],
    subtitleSize: [12, 56],
    concurrency: [1, 6],
    downloadReserve: [0, 102400],
    downloadLimit: [0, 1048576],
    cacheLimit: [0, 4096],
    streamCacheLimit: [-1, 4096],
    historyLimit: [0, 10000],
    historyDays: [0, 3650],
    historySkip: [0, 60],
    searchLimit: [0, 500],
    volume: [0, 1],
    spectrumMax: [4000, 20000],
    spectrumStep: [4, 12],
    spectrumAlpha: [10, 100],
    spectrumFps: [0, 240],
    visualizerFps: [0, 120],
    deskShade: [0, 100],
    speed: [0.5, 2],
    mode: [100, 104],
    minimum: [0, 600],
    offset: [-60, 60],
    fontSize: [16, 52],
    deskSize: [16, 70],
    opacity: [15, 100],
    blur: [0, 100],
    shade: [0, 95],
    follow: [0, 30],
    pan: [-1, 1],
    echo: [0, 0.7],
    high: [20, 4000],
    low: [1000, 20000]
  }
  applyCommandKeys(prefs, data)
  for (const k of Object.keys(defaults) as (keyof Prefs)[]) {
    if (!Object.hasOwn(data, k)) continue
    const raw = Reflect.get(data, k)
    if (Object.hasOwn(interactionOptions, k)) {
      if (validInteractionOption(k, raw)) Reflect.set(prefs, k, raw)
      continue
    }
    if (k === 'foliaAnalysis') {
      // 保留原开关布尔值，未知值不得授权启动推理。
      if (typeof raw === 'boolean' || raw === 'cached') prefs.foliaAnalysis = raw
      continue
    }
    if (k === 'foliaDisplay') {
      if (validFoliaDisplay(raw)) prefs.foliaDisplay = { ...raw, pool: [...raw.pool] }
      continue
    }
    if (k === 'regularLook') {
      if (validRegularAppearance(raw)) prefs.regularLook = { ...raw }
      continue
    }
    if(k==='songThemes'){
      if(validPlayerChoice(k,raw))prefs.songThemes={...raw as Record<string,string>}
      continue
    }
    if (k === 'fillOrder' && !validFillOrder(raw)) continue
    if (!validPlayerChoice(k,raw) || !validRecording(k, raw)) continue
    // 这些字段已按各自的单位校验，底栏的像素偏移不能再套用默认的百分比上限。
    if (k === 'barLift' || k === 'foliaAiEndpoint' || k === 'foliaAiDailyLimit') {
      Reflect.set(prefs, k, raw)
      continue
    }
    if (!validGraphics(k,raw) || !validDesktop(k, raw)) continue
    if (!windowOptionValid(k, raw)) continue
    if (k === 'foliaProfiles') {
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const profiles = effectProfiles(raw)
        // 显式空表用于重置，无法识别的配置不能清空现有调节。
        if (!Object.keys(raw).length || Object.keys(profiles).length) prefs.foliaProfiles = profiles
      }
      continue
    }
    const value = (k === 'uiFont' || k === 'lyricFont') && raw === 'pingfang' ? 'sourcehan' : raw
    if (k === 'spectrumType' && value !== undefined) {
      prefs.spectrumType = parseSpectrumId(value) ?? prefs.spectrumType
      continue
    }
    if (k === 'playQuality' || k === 'downloadQuality') {
      if (audioLevels.includes(value)) prefs[k] = value
      continue
    }
    // 先处理兼有数字和文本的字段，再按默认类型过滤，避免损坏的对象在正则或查表时触发隐式转换。
    if (typeof value !== typeof defaults[k]) continue
    if (k === 'crossfadeCurve' && value !== 'power' && value !== 'linear') continue
    if (k === 'queuePlacement' && !['append', 'insert'].includes(value)) continue
    if (k === 'backdropFit' && value !== 'cover' && value !== 'contain') continue
    if (k === 'mixMirror' && !validMixMirror(value)) continue
    if (k === 'mixAdapter' && (typeof value !== 'string' || (value !== '' && !/^[a-f0-9]{24}$/.test(value)))) continue
    if (k === 'mixStyle' && !['natural', 'balanced', 'dj'].includes(value)) continue
    if (k === 'transition' && !['normal', 'gapless', 'crossfade', 'automix'].includes(value)) continue
    if (k === 'cardMaterial' && !cardMaterials.includes(value)) continue
    if (k === 'barStyle' && !barStyles.includes(value)) continue
    if (k === 'appearanceMode' && !['theme', 'auto', 'light', 'dark'].includes(value)) continue
    if (k === 'updateChannel' && value !== 'stable' && value !== 'preview') continue
    if (k === 'hotSearchColumns' && value !== 2 && value !== 3) continue
    if (k === 'updateReminder' && value !== '' && !readReminder(value)) continue
    if (k === 'localLyricsPriority' && !['local', 'online'].includes(value)) continue
    if (k === 'cachePolicy' && !['exit', 'trim', 'manual', 'overflow'].includes(value)) continue
    if (k === 'spectrumResponse' && !['smooth', 'balanced', 'fast'].includes(value)) continue
    if (Object.hasOwn(viperModes, k) && !viperModes[k as keyof typeof viperModes].includes(value)) continue
    if (k === 'viperImpulse' && value !== '' && (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value))) continue
    if (k === 'spectrumFps' && !spectrumRates.includes(value)) continue
    if (
      [
        'firLatency',
        'skipLimit',
        'resampleQuality',
        'connectionRetries',
        'searchLimit',
        'historyLimit',
        'historyDays',
        'historySkip',
        'cacheLimit',
        'streamCacheLimit',
        'bufferMiB',
        'bufferSeconds',
        'preloadSeconds',
        'mixMax',
        'mixRoll',
        'mixDeviation',
        'mixThreads',
        'crossfadeSeconds',
        'pauseFadeMs',
        'resumeFadeMs',
        'stopFadeMs',
        'smartTarget',
        'pageSize',
        'commentPageSize'
      ].includes(k) &&
      !Number.isInteger(value)
    )
      continue
    if (k === 'nativeDevice' && value !== '' && !endpointId(value)) continue
    if (k === 'sort' && value !== '' && !sorts.some(([id]) => id === value)) continue
    if (k === 'defaultSource' && value !== 'ALL' && !sourceManifest(value)) continue
    if (k === 'windowSize' && value !== 'default' && !windowPresets.includes(value)) continue
    if (k === 'uiFont' && value !== 'system' && !fontFamily(value)) continue
    if (k === 'lyricFont' && value !== 'inherit' && value !== 'system' && !fontFamily(value)) continue
    if ((k === 'fixedPage' || k === 'fixedSection') &&
      (typeof value !== 'string' || value.length > 160 || /[\x00-\x1f]/.test(value))) continue
    if (k === 'fixedSource' && value !== '' && (typeof value !== 'string' || !sourceManifest(value))) continue
    if (k === 'startup' && !['restore', 'main', 'mini', 'tray'].includes(value)) continue
    if (k === 'volumeMode' && !['last', 'fixed', 'muted'].includes(value)) continue
    if (k === 'doubleClick' && !['source', 'replace', 'next', 'append'].includes(value)) continue
    if ((k === 'lyricAlign' || k === 'deskAlign' || k === 'islandLyricAlign') && !['left', 'center', 'right'].includes(value)) continue
    if (k === 'deskBackground' && !['clear', 'soft', 'contrast'].includes(value)) continue
    if ((k === 'desktopText' || k === 'desktopAccent') && !/^#[a-f0-9]{6}$/i.test(value)) continue
    if (k === 'spectrumColor' && !['follow', 'theme', 'cover', 'gradient', 'mono'].includes(value)) continue
    if (k === 'tuneCharacter' && (typeof value !== 'string' || !Object.hasOwn(tuneCharacters, value))) continue
    if (k === 'tuneScene' && (typeof value !== 'string' || !Object.hasOwn(tuneScenes, value))) continue
    if (k === 'tuneKeywords' && (typeof value !== 'string' || value.length > 192)) continue
    if (k === 'foliaColor' && !['original', 'theme', 'cover'].includes(value)) continue
    if (k === 'corners' && !['small', 'normal', 'large'].includes(value)) continue
    if (k === 'commandKeys' || k.startsWith('key') || (k === 'proxy' && (typeof value !== 'string' || !validProxy(value))))
      continue
    if (k === 'ddcId' && value !== '' && !validDdcId(value)) continue
    if (!validListeningKey(k, value)) continue
    if (Object.hasOwn(curves, k)) {
      if (validCurve(k as CurveName, value)) Reflect.set(prefs, k, value)
      continue
    }
    if (
      (k === 'depth' && !depths.includes(value)) ||
      (k === 'output' && !['browser', 'shared', 'exclusive'].includes(value))
    )
      continue
    if (
      (k === 'material' && !['none', 'mica', 'acrylic'].includes(value)) ||
      (k === 'duplicate' && !['rename', 'ask', 'skip'].includes(value)) ||
      (k === 'language' && !['zh', 'en'].includes(value)) ||
      (k === 'close' && !['ask', 'exit', 'hide', 'mini'].includes(value)) ||
      (k === 'deskMode' && !['single', 'dual', 'next'].includes(value))
    )
      continue
    if (k === 'rate' && !sampleRates.includes(value)) continue
    if (k==='downloadAfter' && !['none','notify','folder'].includes(value)) continue
    if ((k==='downloadReserve'||k==='downloadLimit')&&!Number.isInteger(value))continue
    if (k === 'videoMode' && !['stop', 'repeat', 'next'].includes(value)) continue
    if (['mvQuality', 'mvDownloadQuality'].includes(k) && !videoLimits.includes(value)) continue
    if (k === 'script' && !['original', 'cn', 'tw'].includes(value)) continue
    if (
      (k === 'downloadPattern' || k === 'customTemplate') &&
      (!value.includes('{title}') || value.length > 100 || /[\\/]/.test(value))
    )
      continue
    if (k === 'miniEdge' && !miniEdges.some((edge) => edge === value)) continue
    if (
      (Object.hasOwn(miniLimits, k) || ['concurrency', 'glassTint', 'cardTint', 'barGlass'].includes(k)) &&
      !Number.isInteger(value)
    )
      continue
    if (typeof value === 'number') {
      const [low, high] = limits[k] || [0, 100]
      if (
        !Number.isFinite(value) ||
        value < low ||
        value > high ||
        (k === 'mode' && !Number.isInteger(value))
      )
        continue
    }
    if (
      k === 'eq' &&
      (!Array.isArray(value) ||
        value.length !== 10 ||
        !value.every((n) => Number.isFinite(n) && Math.abs(n) <= 12))
    )
      continue
    if (
      typeof value === 'string' &&
      (value.length > 255 ||
        (k === 'theme' && !catalog.themes.some((t) => t.id === value) && !/^[0-9a-f-]{36}$/.test(value)) ||
        (k === 'style' && !catalog.styles.some((t) => t.id === value)))
    )
      continue
    Reflect.set(prefs, k, value)
  }
  prefs.firLatency = Math.max(0, Math.min(prefs.firLatency,prefs.taps.length-1))
  // 旧配置将繁体中文存于文字系统选择器。
  if (prefs.script === 'tw') {
    prefs.script = 'original'
    prefs.traditionalLyric = true
  }
}

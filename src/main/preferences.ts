import { audioLevels } from '../shared/quality'
import { windowPresets } from '../core/layout'
import { fontFamily } from '../shared/fonts'
import { videoHeights } from '../shared/sources'
import { miniEdges } from '../core/mini'
import { sorts } from '../core/lists'
import { endpointId } from '../shared/output'
import { depths } from '../services/wasapi'
import { spectrumId, spectrumRates } from '../core/spectrum'
import { validCurve, curves, limits as effectLimits, type CurveName } from '../shared/effects'
import { validProxy, bindings, allowedKey } from '../shared/keys'
import { channels } from '../shared/sources'
import { defaults, type Prefs } from '../shared/model'
import catalog from '../shared/catalog.json'
export function update(prefs: Prefs, data: unknown) {
  if (!data || typeof data !== 'object') return
  if (Reflect.get(data, 'verbatimTimeline') === false && !('lyricLrcCopy' in data))
    prefs.lyricLrcCopy = true
  if (typeof Reflect.get(data, 'clearOnExit') === 'boolean' && !('cachePolicy' in data))
    prefs.cachePolicy = Reflect.get(data, 'clearOnExit') ? 'exit' : 'trim'
  const limits: Partial<Record<keyof Prefs, number[]>> = {
    miniPosition: [0, 1000],
    miniWidth: [340, 640],
    glassTint: [0, 800],
    barGlass: [0, 2],
    mvQuality: [240, 1440],
    mvDownloadQuality: [240, 1440],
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
    videoSpeed: [0.5, 2],
    videoVolume: [0, 1],
    subtitleOffset: [-30, 30],
    subtitleSize: [12, 56],
    concurrency: [1, 6],
    cacheLimit: [128, 4096],
    historyLimit: [1, 10000],
    searchLimit: [1, 500],
    volume: [0, 1],
    spectrumMax: [4000, 20000],
    spectrumStep: [4, 12],
    spectrumAlpha: [10, 100],
    spectrumFps: [0, 240],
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
  const shortcuts = bindings.map((k) => Reflect.get(data, k) ?? prefs[k])
  if (
    shortcuts.every((x) => typeof x === 'string' && allowedKey(x)) &&
    new Set(shortcuts).size === shortcuts.length
  )
    bindings.forEach((k, i) => (prefs[k] = shortcuts[i]))
  for (const k of Object.keys(defaults) as (keyof Prefs)[]) {
    const raw = Reflect.get(data, k)
    const value = (k === 'uiFont' || k === 'lyricFont') && raw === 'pingfang' ? 'sourcehan' : raw
    if (k === 'spectrumType' && value !== undefined) {
      prefs.spectrumType = spectrumId(value)
      continue
    }
    if (k === 'cachePolicy' && !['exit', 'trim', 'manual'].includes(value)) continue
    if (k === 'spectrumResponse' && !['smooth', 'balanced', 'fast'].includes(value)) continue
    if (k === 'spectrumFps' && !spectrumRates.includes(value)) continue
    if (
      ['skipLimit', 'resampleQuality', 'connectionRetries', 'searchLimit', 'historyLimit'].includes(k) &&
      !Number.isInteger(value)
    )
      continue
    if (k === 'nativeDevice' && value !== '' && !endpointId(value)) continue
    if (k === 'sort' && value !== '' && !sorts.some(([id]) => id === value)) continue
    if (k === 'defaultSource' && value !== 'ALL' && !Object.hasOwn(channels, value)) continue
    if (k === 'windowSize' && value !== 'default' && !windowPresets.includes(value)) continue
    if (k === 'uiFont' && value !== 'system' && !fontFamily(value)) continue
    if (k === 'lyricFont' && value !== 'inherit' && value !== 'system' && !fontFamily(value)) continue
    if (k === 'startup' && !['restore', 'main', 'mini', 'tray'].includes(value)) continue
    if (k === 'volumeMode' && !['last', 'fixed', 'muted'].includes(value)) continue
    if (k === 'doubleClick' && !['source', 'replace', 'next', 'append'].includes(value)) continue
    if ((k === 'lyricAlign' || k === 'deskAlign') && !['left', 'center', 'right'].includes(value)) continue
    if (k === 'deskBackground' && !['clear', 'soft', 'contrast'].includes(value)) continue
    if ((k === 'desktopText' || k === 'desktopAccent') && !/^#[a-f0-9]{6}$/i.test(value)) continue
    if (k === 'spectrumColor' && !['follow', 'theme', 'cover', 'gradient', 'mono'].includes(value)) continue
    if (k === 'foliaColor' && !['original', 'theme', 'cover'].includes(value)) continue
    if (k === 'corners' && !['small', 'normal', 'large'].includes(value)) continue
    if (k.startsWith('key') || (k === 'proxy' && (typeof value !== 'string' || !validProxy(value))))
      continue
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
    if (k === 'rate' && ![44100, 48000, 88200, 96000, 192000].includes(value)) continue
    if (k === 'videoMode' && !['stop', 'repeat', 'next'].includes(value)) continue
    if (k === 'playQuality' || k === 'downloadQuality') {
      if (audioLevels.includes(value)) prefs[k] = value
      continue
    }
    if (typeof value !== typeof defaults[k]) continue
    if (['mvQuality', 'mvDownloadQuality'].includes(k) && !videoHeights.includes(value)) continue
    if (k === 'script' && !['original', 'cn', 'tw'].includes(value)) continue
    if (k === 'downloadPattern' && (!value.includes('{title}') || value.length > 100)) continue
    if (k === 'miniEdge' && !miniEdges.some((edge) => edge === value)) continue
    if (
      ['miniWidth', 'miniPosition', 'concurrency', 'glassTint', 'barGlass'].includes(k) &&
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
  // Older profiles stored Traditional Chinese in the script selector.
  if (prefs.script === 'tw') {
    prefs.script = 'original'
    prefs.traditionalLyric = true
  }
}

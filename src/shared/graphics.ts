// Shared by preference validation, presets and the rendering hosts. Keep the
// user's individual choices intact when motion is suppressed temporarily.
export const graphicsDefaults = {
  followSystemMotion: true,
  staticLyrics: false,
  stillHome: false,
  reduceBackground: false,
  reduceOverlays: false,
  reduceCollections: false,
  reduceFeedback: false,
  reduceSettingsScroll: false,
  visualizerFps: 0,
  lyricRenderScale: 1,
  lyricAntialias: 'auto',
  glowQuantize: 'auto',
  backgroundThrottling: false,
  gpuPreference: 'auto'
}
export const renderRates = [0, 24, 30, 60, 90, 120]
export const pixelScales = [0.5, 0.75, 1, 1.5, 2]
export const switches = ['auto', 'on', 'off']
export const gpuChoices = ['auto', 'high-performance', 'low-power']

export function validGraphics(key: string, value: unknown) {
  switch (key) {
    case 'visualizerFps':
      return typeof value === 'number' && renderRates.includes(value)
    case 'lyricRenderScale':
      return typeof value === 'number' && pixelScales.includes(value)
    case 'glowQuantize':
    case 'lyricAntialias':
      return typeof value === 'string' && switches.includes(value)
    case 'gpuPreference':
      return typeof value === 'string' && gpuChoices.includes(value)
    default:
      return true
  }
}

type Graphics = typeof graphicsDefaults & { reduce: boolean; reduceListMotion: boolean; powerSave: boolean }
export function motionPlan(p: Graphics, system: boolean) {
  const forced = p.followSystemMotion && system
  const reduce = forced || p.reduce
  return {
    forced,
    reduce,
    overlays: reduce || p.reduceOverlays,
    lists: reduce || p.reduceListMotion,
    collections: reduce || p.reduceCollections || p.reduceListMotion,
    feedback: reduce || p.reduceFeedback,
    settings: reduce || p.reduceSettingsScroll,
    backdrop: reduce || p.reduceBackground,
    lyrics: reduce || p.staticLyrics,
    fps: p.powerSave ? Math.min(30, p.visualizerFps || 30) : p.visualizerFps
  }
}

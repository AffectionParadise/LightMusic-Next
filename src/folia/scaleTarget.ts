// These bundled visualizers lay out their own fixed artwork. The LIZI bridge
// and four standalone renderers draw neither host subtitles nor scaled glyphs.
const fixed = new Set(['zichao', 'pixel-journey', 'candy-flight', 'huayu'])
const secondary = new Set([
  'cinerama', 'letterpress', 'moonfall', 'sandglint', 'signal-channel', 'sweet-lyrics',
  'visualizer-jump', 'visualizer-kinetic', 'visualizer-prompt', 'zhaixing'
])

export function scaleTarget(mode: string) {
  if (!mode.startsWith('mod:')) return 'lyrics'
  const owner = mode.split(':')[1]
  if (owner.startsWith('lizi-') || fixed.has(owner)) return 'stage'
  return secondary.has(owner) ? 'subtitles' : 'lyrics'
}

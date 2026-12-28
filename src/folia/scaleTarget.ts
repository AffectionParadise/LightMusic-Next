// 这些可视化组件自行排版固定图像。LIZI 桥和四个独立渲染器均不绘制宿主字幕或缩放字形。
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

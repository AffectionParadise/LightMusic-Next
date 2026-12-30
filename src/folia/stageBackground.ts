// 轻音画布替代的是 Folia 共用背景层。不能把这种替代当成整页透明，
// 否则町景会移除天空，米偌的纸面和雾笺的窗外场景也会被关闭。
export function ownsStageBackground<T>(
  entry: { background?: unknown; showsBackground?: (tunings: T) => boolean } | undefined,
  tunings: T
) {
  return entry?.background === false || entry?.showsBackground?.(tunings) === false
}

// 粒子模组把混合方式写在内层文档框上。跨文档无法直接与播放器底图混合，
// 只同步当前样式自己声明的模式，不读内层文档，也不改变画布像素。
export function watchStageBlend(mode: string, notify: (blend: string) => void) {
  const root = document.getElementById('stage')
  if (!root) return
  const layer = '[data-visualizer-style="' + CSS.escape(mode) + '"]:not([inert])'
  let frame: HTMLIFrameElement | null = null
  let last = ''
  const sync = () => {
    const value = frame?.style.mixBlendMode
    const blend = value === 'screen' || value === 'multiply' ? value : ''
    if (blend !== last) {
      last = blend
      notify(blend)
    }
  }
  const find = () => {
    const current = root.querySelector<HTMLIFrameElement>(layer + ' iframe')
    if (current === frame) return
    style.disconnect()
    frame = current
    if (frame) style.observe(frame, { attributes: true, attributeFilter: ['style'] })
    sync()
  }
  const style = new MutationObserver(sync)
  const mount = new MutationObserver(find)
  mount.observe(root, { childList: true, subtree: true })
  find()
  return () => {
    mount.disconnect()
    style.disconnect()
  }
}

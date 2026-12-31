// 轻音画布替代的是 Folia 共用背景层。不能把这种替代当成整页透明，
// 否则町景会移除天空，米偌的纸面和雾笺的窗外场景也会被关闭。
export function ownsStageBackground<T>(
  entry: { background?: unknown; showsBackground?: (tunings: T) => boolean } | undefined,
  tunings: T
) {
  return entry?.background === false || entry?.showsBackground?.(tunings) === false
}

// 过渡期间旧模组也有文档框。只有当前层已经挂载，才能区分普通混合和暂时没有画面。
export function stageBlendFrame(mode: string, root = document.getElementById('stage')) {
  const layer = '[data-visualizer-style="' + CSS.escape(mode) + '"]:not([inert])'
  return root?.querySelector<HTMLIFrameElement>(layer + ' iframe') ?? null
}

// 粒子模组把混合方式写在内层文档框上。跨文档无法直接与播放器底图混合，
// 只同步当前样式自己声明的模式，不读内层文档，也不改变画布像素。
export function watchStageBlend(mode: string, notify: (blend: string) => void) {
  const root = document.getElementById('stage')
  if (!root) return
  let frame = stageBlendFrame(mode, root)
  const read = () => {
    const value = frame?.style.mixBlendMode
    return value === 'screen' || value === 'multiply' ? value : ''
  }
  let last = read()
  const sync = () => {
    // 替换内嵌文档时，卸载和重挂可能分属两次提交。只接受新文档实际声明的混合方式。
    if (!frame) return
    const blend = read()
    if (blend !== last) {
      last = blend
      notify(blend)
    }
  }
  const style = new MutationObserver(sync)
  const observe = () => {
    if (frame) style.observe(frame, { attributes: true, attributeFilter: ['style'] })
  }
  const mount = new MutationObserver(() => {
    const current = stageBlendFrame(mode, root)
    if (current === frame) return
    style.disconnect()
    frame = current
    observe()
    sync()
  })
  mount.observe(root, { childList: true, subtree: true })
  observe()
  return {
    initial: last,
    stop() {
      mount.disconnect()
      style.disconnect()
    }
  }
}

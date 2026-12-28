import { type Trigger, actions, accessibleName } from './hintContent'

// 每个文档持有自己的节点构造器和观察器，避免跨画中画窗口误判 SVG 节点。
export function hintTitles(document: Document, resumeHint: (target: Trigger) => void) {
  const window = document.defaultView!
  const { Element, MutationObserver } = window
  const importedLabels = new WeakMap<Trigger, string>()
  function adopt(node: Trigger, text: string) {
    const previous = importedLabels.get(node)
    // 不得覆盖应用显式提供的标签或提示。
    if (node.dataset.tip === previous) {
      if (text) node.dataset.tip = text
      else delete node.dataset.tip
    }
    if (
      node.matches(actions) &&
      !node.textContent?.trim() &&
      !node.hasAttribute('aria-labelledby') &&
      (node.getAttribute('aria-label') ?? undefined) === previous
    ) {
      if (text) node.setAttribute('aria-label', text)
      else node.removeAttribute('aria-label')
    }
    if (text) importedLabels.set(node, text)
    else importedLabels.delete(node)
  }
  function migrateTitle(node: Trigger) {
    const text = node.getAttribute('title')
    if (text === null) return
    node.removeAttribute('title')
    adopt(node, text.trim())
  }
  // 指针停止后图标才可能加载完成。仅观察当前操作或图形的插入，以及其标题文字变化。
  const svgTitles = new MutationObserver((records) => {
    for (const { target, addedNodes } of records) {
      const title = target instanceof Element ? target : target.parentElement
      if (title instanceof window.SVGTitleElement) {
        if (title.isConnected) adoptSvgTitle(title, true)
        continue
      }
      for (const node of addedNodes) {
        if (!(node instanceof Element) || !node.isConnected) continue
        if (node instanceof window.SVGTitleElement) adoptSvgTitle(node, true)
        else for (const child of node.querySelectorAll('title'))
          if (child instanceof window.SVGTitleElement) adoptSvgTitle(child, true)
      }
    }
  })
  function adoptSvgTitle(title: SVGTitleElement, late = false) {
    svgTitles.observe(title, { childList: true, characterData: true, subtree: true })
    const parent = title.parentElement
    const text = title.textContent?.trim()
    if (!(parent instanceof window.SVGElement) || !text) return
    // 为管理节点生命周期的渲染器和编号引用保留节点。
    title.textContent = ''
    if (title.id) title.setAttribute('aria-label', text)
    const button = parent.closest<Trigger>(actions)
    const target = parent.localName === 'svg' && button ? button : parent
    adopt(target, text)
    if (target === parent && !parent.hasAttribute('aria-hidden') && !accessibleName(parent))
      parent.setAttribute('aria-label', text)
    if (late) resumeHint(target)
  }
  function migrateSvg(source: Element) {
    // 图标可忽略指针事件，键盘焦点也落在操作控件上。
    const graphic = source.closest(actions) ?? source.closest('svg')
    if (!graphic) return
    for (const title of graphic.querySelectorAll('title'))
      if (title instanceof window.SVGTitleElement) adoptSvgTitle(title)
    svgTitles.observe(graphic, { childList: true, subtree: true })
  }
  return { migrateTitle, migrateSvg, disconnectTitles: () => svgTitles.disconnect() }
}

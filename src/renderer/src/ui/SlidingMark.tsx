import { highlightBounds } from './highlightBounds'
import { tabScrollLeft } from './tabVisibility'

// 旧标记已移出视口时避免扫过无关行。
function reveal(menu: HTMLElement, target: HTMLElement, mark: HTMLElement, inset: number) {
  const top = target.offsetTop
  const bottom = top + target.offsetHeight
  const available = Math.max(target.offsetHeight, menu.clientHeight - inset)
  if (top < menu.scrollTop) menu.scrollTop = top
  else if (bottom > menu.scrollTop + available) menu.scrollTop = bottom - available

  if (mark.hidden) return false
  const viewport = menu.getBoundingClientRect()
  const source = mark.getBoundingClientRect()
  return source.bottom > viewport.top && source.top < viewport.bottom - inset
}

const active =
  ':scope > button:is([aria-current]:not([aria-current=false]), [aria-pressed=true], [aria-selected=true])'

// 跟踪已提交选择而非点击，键盘、溢出菜单、设置滚动联动和异步变化统一更新无障碍属性。
function followSelection(node: HTMLSpanElement | null) {
  if (!node) return
  const mark = node
  const group = mark.parentElement!
  const vertical = group.classList.contains('sliding')
  const selector = vertical ? 'button[aria-current="page"]' : active
  let previous: HTMLElement | null = null
  let last: ReturnType<typeof highlightBounds> | undefined
  let tracked: { tab: HTMLElement; bounds: ReturnType<typeof highlightBounds>; scroll: number } | undefined
  function rememberScroll() {
    if (!tracked) return
    // 前置标签缩短时，浏览器可能先将滚动位置钳到新上限。此时仍用上次位置判断焦点原本是否可见。
    const left = group.scrollLeft
    if (left < tracked.scroll && left >= group.scrollWidth - group.clientWidth - 1) return
    tracked.scroll = left
  }
  let lastHeight = 0
  let lastWidth = 0
  function align() {
    const target = group.querySelector<HTMLElement>(selector)
    if (!target?.offsetHeight || !target.checkVisibility({ visibilityProperty: true })) {
      mark.hidden = true
      // 打开播放页会隐藏曲库但不切页，返回时不能为显示旧选择而覆盖手动滚动位置。
      if (!vertical || target !== previous) previous = null
      lastHeight = lastWidth = 0
      last = undefined
      tracked = undefined
      return
    }
    const box = highlightBounds(group, target)
    const inset = vertical ? parseFloat(getComputedStyle(group).scrollPaddingBottom) || 0 : 0
    if (vertical) {
      // 缩小视口或增高播放器可能遮挡偏移未变的选中项，保留用户主动滚出视口的位置。
      const height = Math.max(target.offsetHeight, group.clientHeight - inset)
      const bottom = target.offsetTop + target.offsetHeight - group.scrollTop
      if (target === previous && height < lastHeight && bottom > height && bottom <= lastHeight + 1) {
        group.scrollTop += bottom - height
      }
      lastHeight = height
    }
    const width = group.clientWidth
    const resized = !vertical && width !== lastWidth
    lastWidth = width
    const changed = previous !== target
    let scrolled = false
    if (!vertical && group.scrollWidth > width && getComputedStyle(group).overflowX === 'auto') {
      // 字体加载或计数变化可挤走选中项。键盘浏览其他标签时优先保留焦点所在项。
      const focus = document.activeElement
      const tab = !changed && focus instanceof HTMLButtonElement && focus.parentElement === group
        ? focus
        : target
      const bounds = tab === target ? box : highlightBounds(group, tab)
      const before = !changed && !resized && tracked?.tab === tab ? tracked : undefined
      const pad = parseFloat(getComputedStyle(group).scrollPaddingLeft) || 0
      const left = tabScrollLeft(bounds, before?.bounds, group.scrollLeft, width, pad, before?.scroll)
      if (left !== group.scrollLeft) {
        group.scrollLeft = left
        scrolled = true
      }
      tracked = { tab, bounds, scroll: group.scrollLeft }
    } else {
      tracked = undefined
    }
    if (
      !changed &&
      !resized &&
      !scrolled &&
      box.left === last?.left &&
      box.top === last.top &&
      box.width === last.width &&
      box.height === last.height
    )
      return
    // 滑动中调整大小或刷新计数可能修正终点，此时移除过渡会使标记突跳。
    let offscreen = vertical && changed && !reveal(group, target, mark, inset)
    // 滑动中重排可能让旧高亮超出新轨道，避免从已裁切或无关选择开始动画。
    if (!vertical && previous && !mark.hidden) {
      const rail = group.getBoundingClientRect()
      const current = mark.getBoundingClientRect()
      offscreen = current.left < rail.left - 1 || current.right > rail.right + 1
    }
    const reflow = !changed && !mark.getAnimations().length
    mark.toggleAttribute('data-static', !previous || offscreen || reflow)
    mark.hidden = false
    mark.style.transform = `translate(${box.left}px, ${box.top}px)`
    mark.style.width = box.width + 'px'
    mark.style.height = box.height + 'px'
    last = box
    previous = target
  }
  const sizes = new ResizeObserver(align)
  function watchSizes() {
    sizes.disconnect()
    sizes.observe(group)
    // 当前行上方的标题和容器也影响其偏移。
    for (const child of group.children) {
      if (child !== mark && (vertical || child.matches('button'))) sizes.observe(child)
    }
  }
  const changes = new MutationObserver((records) => {
    if (records.some((r) => r.type === 'childList' && r.target === group)) watchSizes()
    // 切换纯图标时轨道与各行同时变化，须同次提交对齐，忽略下载标记内部的无关更新。
    else if (vertical && !records.some((r) => r.target === group || r.attributeName === 'aria-current'))
      return
    align()
  })
  changes.observe(group, {
    subtree: true,
    childList: true,
    attributeFilter: vertical
      ? ['aria-current', 'class']
      : ['aria-current', 'aria-pressed', 'aria-selected', 'data-hidden']
  })
  // 首次尺寸观察发生在父级恢复页面选择后、绘制前，不能按过期索引播放动画。
  mark.hidden = true
  if (!vertical) group.addEventListener('scroll', rememberScroll)
  watchSizes()
  return () => {
    sizes.disconnect()
    changes.disconnect()
    group.removeEventListener('scroll', rememberScroll)
  }
}

export function SlidingMark() {
  return <span className="slide-mark" aria-hidden="true" ref={followSelection} />
}

import { highlightBounds } from './highlightBounds'

function slidePosition(group: HTMLElement, selected: HTMLElement) {
  const { left, top, width, height } = highlightBounds(group, selected)
  return {
    transform: `translate(${left}px, ${top}px)`,
    width: width + 'px',
    height: height + 'px'
  }
}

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
  let last: ReturnType<typeof slidePosition> | undefined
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
      return
    }
    const box = slidePosition(group, target)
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
    if (
      !resized &&
      target === previous &&
      box.transform === last?.transform &&
      box.width === last.width &&
      box.height === last.height
    )
      return
    // 滑动中调整大小或刷新计数可能修正终点，此时移除过渡会使标记突跳。
    const changed = previous !== target
    let offscreen = vertical && changed && !reveal(group, target, mark, inset)
    if (!vertical && (changed || resized)) {
      // 标签行可从换行变为横向滚动，仅移动当前行，保留键盘停留在未选标签的状态。
      if (group.scrollWidth > width && getComputedStyle(group).overflowX === 'auto') {
        const focus = document.activeElement
        const tab = !changed && focus instanceof HTMLButtonElement && focus.parentElement === group
          ? focus
          : target
        const pad = parseFloat(getComputedStyle(group).scrollPaddingLeft) || 0
        const start = tab.offsetLeft - pad
        const end = tab.offsetLeft + tab.offsetWidth + pad
        if (start < group.scrollLeft) group.scrollLeft = start
        else if (end > group.scrollLeft + width) group.scrollLeft = end - width
      }
      // 滑动中重排可能让旧高亮超出新轨道，避免从已裁切或无关选择开始动画。
      if (previous && !mark.hidden) {
        const rail = group.getBoundingClientRect()
        const current = mark.getBoundingClientRect()
        offscreen = current.left < rail.left - 1 || current.right > rail.right + 1
      }
    }
    const reflow = !changed && !mark.getAnimations().length
    mark.toggleAttribute('data-static', !previous || offscreen || reflow)
    mark.hidden = false
    Object.assign(mark.style, box)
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
  watchSizes()
  return () => {
    sizes.disconnect()
    changes.disconnect()
  }
}

export function SlidingMark() {
  return <span className="slide-mark" aria-hidden="true" ref={followSelection} />
}

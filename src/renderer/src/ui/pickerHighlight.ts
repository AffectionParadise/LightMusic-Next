import { highlightBounds } from './highlightBounds'

// 可定制选择器在滚动浮层中渲染子项。仅附加一个非选项节点，焦点、按键和提交仍由浏览器管理。
export function createPickerHighlight() {
  const mark = document.createElement('span')
  mark.className = 'picker-highlight'
  mark.setAttribute('aria-hidden', 'true')
  let current: HTMLElement | null = null
  let lastTarget: EventTarget | null = null

  function clear() {
    lastTarget = null
    if (!current) return
    current = null
    sizes.disconnect()
    changes.disconnect()
    mark.parentElement?.removeEventListener('pointerleave', clear)
    mark.remove()
  }

  function align() {
    const menu = mark.parentElement
    if (!menu || !current?.isConnected || !current.offsetHeight) return clear()
    const box = menu instanceof HTMLSelectElement
      ? optionBounds(menu, current, mark)
      : highlightBounds(menu, current)
    mark.style.width = box.width + 'px'
    mark.style.height = box.height + 'px'
    mark.style.transform = `translate(${box.left}px, ${box.top}px)`
  }
  const sizes = new ResizeObserver(align)
  const changes = new MutationObserver(clear)

  function move(target: EventTarget | null) {
    if (target === lastTarget) return
    const row =
      target instanceof Element
        ? target.closest<HTMLElement>(
            'option, .lookup-tips > [role="option"], .command-list > [role="option"]'
          )
        : null
    const menu = row?.closest<HTMLElement>('select:open, .lookup-tips, .command-list')
    if (!row || !menu || row.matches(':disabled, [aria-disabled="true"]')) {
      clear()
      lastTarget = target
      return
    }
    if (current === row) {
      lastTarget = target
      return
    }
    if (menu !== mark.parentElement) {
      clear()
      menu.append(mark)
      menu.addEventListener('pointerleave', clear)
      // React 替换或扩展结果时移除临时子项。
      changes.observe(menu, { childList: true, subtree: true, attributeFilter: ['disabled', 'hidden'] })
    }
    // 首次进入没有上一行。之后由同一过渡从当前插值位置转向新目标，反向时也一样。
    mark.toggleAttribute('data-sliding', !!current)
    lastTarget = target
    current = row
    sizes.disconnect()
    sizes.observe(row)
    align()
  }
  return { move, clear }
}

// 原生选择器在顶层绘制，不能使用触发框的位置。以首个可见选项为原点，避开高亮自身的过渡。
function optionBounds(menu: HTMLSelectElement, row: HTMLElement, mark: HTMLElement) {
  const first = menu.querySelector<HTMLOptionElement>('option:not([hidden])')
  const start = first?.offsetHeight ? first : row
  const origin = start.getBoundingClientRect()
  const box = row.getBoundingClientRect()
  return {
    left: start.offsetLeft - mark.offsetLeft + (box.left - origin.left),
    top: start.offsetTop - mark.offsetTop + (box.top - origin.top),
    width: box.width,
    height: box.height
  }
}

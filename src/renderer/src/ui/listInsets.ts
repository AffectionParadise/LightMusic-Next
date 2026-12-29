// 滚动、键盘定位和虚拟行共用同一组边界。独立参数页也会测量，避免依赖主窗口的浏览记录。
export function listInsets(el: HTMLElement) {
  const style = getComputedStyle(el)
  const top = parseFloat(style.scrollPaddingTop) || 0
  const dock = parseFloat(style.scrollPaddingBottom) || 0
  const height = el.clientHeight - top - dock
  // 仅显示图标的侧栏和矮窗口下仍须为末行及焦点留出空间。
  const form = style.getPropertyValue('--return-layout').trim() === 'form'
  const [size, space] = el.clientWidth < 68 ? [24, 36]
    : height < 108 ? [24, 26]
    : form ? [28, 36]
    : height >= 140 ? [40, 60] : [32, 40]
  const paddingEnd = parseFloat(style.paddingInlineEnd) || 0
  return { top, height, dock, size, space, paddingEnd, bottom: dock + space, overflow: style.overflowY, gap: parseFloat(style.rowGap) || 0 }
}

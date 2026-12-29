// Chromium 的滚动位置保留小数，内容和视口高度却分别取整。两次取整的差最多是一个 CSS 像素。
export function menuOffset(node: Element) {
  const x = node.scrollLeft
  const y = node.scrollTop
  const bottom = y > 0 && Math.abs(node.scrollHeight - node.clientHeight - y) <= 1
  return { x, y, bottomHeight: bottom ? node.getBoundingClientRect().height : undefined }
}

export function menuScrollAction(node: Element, start: ReturnType<typeof menuOffset>) {
  if (node.scrollLeft !== start.x) return 'close'
  if (node.scrollTop === start.y) return 'keep'
  // 工具栏收起时列表变高，浏览器会把末尾位置夹回新的上限。固定高度下的微小滚动也要关闭。
  if (start.bottomHeight !== undefined && node.scrollTop < start.y &&
    Math.abs(node.scrollHeight - node.clientHeight - node.scrollTop) <= 1 &&
    node.getBoundingClientRect().height > start.bottomHeight) return 'resize'
  return 'close'
}

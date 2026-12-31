type TabBounds = { left: number; width: number }

// 改选或改变视口时由调用方清除旧边界。仅内容重排时，保留用户主动滚出视口的位置。
export function tabScrollLeft(
  box: TabBounds,
  before: TabBounds | undefined,
  scroll: number,
  width: number,
  padding: number,
  previousScroll = scroll
) {
  if (before) {
    if (box.left === before.left && box.width === before.width) return scroll
    // 分数缩放下实际滚动位置会对齐到设备像素。
    if (before.left < previousScroll - 1 || before.left + before.width > previousScroll + width + 1) return scroll
  }
  const start = box.left - padding
  const end = box.left + box.width + padding
  // 超宽标签优先显示开头，避免反复测量时在两端来回跳动。
  if (start < scroll || end - start > width) return Math.max(0, start)
  if (end > scroll + width) return end - width
  return scroll
}

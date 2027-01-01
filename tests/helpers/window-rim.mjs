import assert from 'node:assert/strict'

// 外侧三行和三列逐像素取样，四个圆角检查完整方块。各区互不重叠，不跳过交界处。
export function checkRim({ width, height, radius, pixel, expected }) {
  const r = Math.min(radius, Math.floor(Math.min(width, height) / 2))
  assert(r >= 3)
  const issues = []
  function area(name, left, top, right, bottom) {
    let count = 0
    let first
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const rgb = pixel(x, y)
        if (expected(x, y, rgb)) continue
        first ??= { x, y, rgb }
        count++
      }
    }
    if (count) issues.push({ name, count, first })
  }
  area('top-left', 0, 0, r, r)
  area('top-right', width - r, 0, width, r)
  area('bottom-left', 0, height - r, r, height)
  area('bottom-right', width - r, height - r, width, height)
  area('top', r, 0, width - r, 3)
  area('bottom', r, height - 3, width - r, height)
  area('left', 0, r, 3, height - r)
  area('right', width - 3, r, width, height - r)
  return issues
}

// 系统圆角允许在衬底与实色之间混合，直边必须保持填色。各通道分别判断，避免漏掉等亮度偏色。
export function inRange(rgb, a, b = a, tolerance = 7) {
  return rgb.every((v, k) =>
    v >= Math.min(a[k], b[k]) - tolerance && v <= Math.max(a[k], b[k]) + tolerance
  )
}

// 浅色标题栏与深色衬底之间的灰阶范围很宽。三个通道必须能由同一个覆盖比例混合得到。
export function blended(rgb, a, b) {
  let low = 0, high = 1
  for (let k = 0; k < 3; k++) {
    const delta = b[k] - a[k]
    const distance = rgb[k] - a[k]
    if (!delta) {
      if (Math.abs(distance) > 7) return false
      continue
    }
    const margin = 7 / Math.abs(delta)
    low = Math.max(low, distance / delta - margin)
    high = Math.min(high, distance / delta + margin)
  }
  return low <= high
}

// 透明窗口边距内还可能有托盘、歌词工具栏等独立轮廓。逐行、逐列寻找阴影和面板两侧的边界。
export function checkAlphaRim(width, height, alpha, matches) {
  let visible = false
  for (const threshold of [1, 64, 160]) {
    for (const horizontal of [true, false]) {
      const length = horizontal ? width : height
      const lines = horizontal ? height : width
      for (let line = 0; line < lines; line++) {
        const ink = (i) => (horizontal ? alpha(i, line) : alpha(line, i)) >= threshold
        let start = 0, end = length - 1
        while (start < length && !ink(start)) start++
        if (start === length) continue
        while (end > start && !ink(end)) end--
        for (const edge of [start, end]) {
          for (let i = Math.max(0, edge - 2); i <= Math.min(length - 1, edge + 2); i++) {
            const x = horizontal ? i : line, y = horizontal ? line : i
            if (!matches(x, y)) return { x, y, threshold }
            if (alpha(x, y) >= 160) visible = true
          }
        }
      }
    }
  }
  assert(visible, '透明窗口没有可见内容')
}

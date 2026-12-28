// 消除视口坐标相减时的浮点误差，避免同一行重复触发过渡，或把刚好三行的移动误判为远跳。
function pixels(value: number) {
  return Math.round(value * 100) / 100
}

// 高亮相对滚动容器的内边缘定位。offset 系列会舍入分数像素，缩放后会在焦点环旁露出底色。
export function highlightBounds(container: HTMLElement, row: HTMLElement, mark?: HTMLElement) {
  const origin = container.getBoundingClientRect()
  const box = row.getBoundingClientRect()
  const style = getComputedStyle(container)
  // 弹窗入场时父级正在缩放。将视口坐标还原为布局尺寸，避免高亮再次跟随父级缩放。
  const x = origin.width ? parseFloat(style.width) / origin.width : 1
  const y = origin.height ? parseFloat(style.height) / origin.height : 1
  let left = (box.left - origin.left) * x - parseFloat(style.borderLeftWidth) + container.scrollLeft
  // 双侧预留的左滚动槽也在绝对定位原点之外。clientLeft 会舍入，改用同一帧的高亮边缘扣除当前平移，
  // 这样不依赖滚动条实际宽度，也能在入场缩放和反向过渡中定位。
  if (mark && (style.scrollbarGutter.includes('both-edges') || style.direction === 'rtl')) {
    const transform = getComputedStyle(mark).transform
    const shift = transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m41
    left = (box.left - mark.getBoundingClientRect().left) * x + shift
  }
  return {
    left: pixels(left),
    top: pixels((box.top - origin.top) * y - parseFloat(style.borderTopWidth) + container.scrollTop),
    width: pixels(box.width * x),
    height: pixels(box.height * y)
  }
}

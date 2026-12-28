// 消除视口坐标相减时的浮点误差，避免同一行重复触发过渡，或把刚好三行的移动误判为远跳。
function pixels(value: number) {
  return Math.round(value * 100) / 100
}

// 高亮相对滚动容器的内边缘定位。offset 系列会舍入分数像素，缩放后会在焦点环旁露出底色。
export function highlightBounds(container: HTMLElement, row: HTMLElement) {
  const origin = container.getBoundingClientRect()
  const box = row.getBoundingClientRect()
  const style = getComputedStyle(container)
  // 弹窗入场时父级正在缩放。将视口坐标还原为布局尺寸，避免高亮再次跟随父级缩放。
  const x = origin.width ? parseFloat(style.width) / origin.width : 1
  const y = origin.height ? parseFloat(style.height) / origin.height : 1
  return {
    left: pixels((box.left - origin.left) * x - parseFloat(style.borderLeftWidth) + container.scrollLeft),
    top: pixels((box.top - origin.top) * y - parseFloat(style.borderTopWidth) + container.scrollTop),
    width: pixels(box.width * x),
    height: pixels(box.height * y)
  }
}

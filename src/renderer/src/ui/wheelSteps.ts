// 横向手势和缩放交给浏览器。触控板连续输入逐步响应，反向时不继承惯性。
export function wheelSteps(
  row: HTMLElement,
  enabled: (direction: -1 | 1) => boolean,
  step: (direction: -1 | 1) => void
) {
  let distance = 0
  let last = 0
  function wheel(event: WheelEvent) {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return
    const { deltaY, deltaX, timeStamp } = event
    if (!deltaY || Math.abs(deltaX) >= Math.abs(deltaY)) return
    if (!enabled(deltaY > 0 ? 1 : -1)) {
      distance = 0
      return
    }
    event.preventDefault()
    if (timeStamp - last > 160 || Math.sign(deltaY) !== Math.sign(distance)) distance = 0
    last = timeStamp
    distance += event.deltaMode ? Math.sign(deltaY) * 40 : deltaY
    if (Math.abs(distance) < 40) return
    step(distance > 0 ? 1 : -1)
    distance = 0
  }
  row.addEventListener('wheel', wheel, { passive: false })
  return () => row.removeEventListener('wheel', wheel)
}

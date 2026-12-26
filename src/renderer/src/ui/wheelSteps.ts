// Leave horizontal gestures and zoom to the browser. Trackpad bursts yield one step
// at a time, without carrying momentum into the opposite direction.
export function wheelSteps(
  row: HTMLElement,
  enabled: () => boolean,
  step: (direction: -1 | 1) => void
) {
  let distance = 0
  let last = 0
  function wheel(event: WheelEvent) {
    if (!enabled() || event.ctrlKey || event.metaKey) return
    const { deltaY, deltaX, timeStamp } = event
    if (!deltaY || Math.abs(deltaX) >= Math.abs(deltaY)) return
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

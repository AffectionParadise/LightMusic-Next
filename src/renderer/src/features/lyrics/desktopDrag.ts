type DragPoint = { x: number; y: number; horizontal: boolean }

// 静止的透明窗口可能等下一次合成才派发 pointermove。只在抓取期间接收原始移动，
// 同时保留普通事件，覆盖未提供原始事件的设备和窗口内自动化操作。
export function trackDesktopDrag(
  target: EventTarget & Pick<HTMLElement, 'hasPointerCapture'>,
  pointer: number,
  move: (point: DragPoint) => void
) {
  let last: DragPoint | undefined
  let stamp = -Infinity
  function update(event: Event) {
    if (!(event instanceof PointerEvent) || event.pointerId !== pointer ||
      !target.hasPointerCapture(pointer) || event.timeStamp < stamp) return
    stamp = event.timeStamp
    // 仅在主进程采用的整数逻辑坐标发生变化时发送，避免移窗本身再次产生相同的移动请求。
    const x = Math.round(event.screenX)
    const y = Math.round(event.screenY)
    const horizontal = event.shiftKey
    if (last && x === last.x && y === last.y && horizontal === last.horizontal) return
    last = { x, y, horizontal }
    move(last)
  }
  target.addEventListener('pointerrawupdate', update)
  target.addEventListener('pointermove', update)
  return () => {
    target.removeEventListener('pointerrawupdate', update)
    target.removeEventListener('pointermove', update)
  }
}

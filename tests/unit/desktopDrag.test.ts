import { afterEach, expect, it, vi } from 'vitest'
import { trackDesktopDrag } from '../../src/renderer/src/features/lyrics/desktopDrag'

class TestPointer extends Event {
  constructor(type: string, readonly pointerId: number, readonly screenX: number,
    readonly screenY: number, readonly shiftKey: boolean, stamp: number) {
    super(type)
    Object.defineProperty(this, 'timeStamp', { value: stamp })
  }
}

function gesture() {
  vi.stubGlobal('PointerEvent', TestPointer)
  let captured = true
  const area = Object.assign(new EventTarget(), { hasPointerCapture: () => captured })
  const move = vi.fn()
  const stop = trackDesktopDrag(area, 7, move)
  const send = (type: string, stamp: number, x: number, shift = false, pointer = 7) =>
    area.dispatchEvent(new TestPointer(type, pointer, x, -33.6, shift, stamp))
  return { send, move, stop, release() { captured = false } }
}

afterEach(() => { vi.unstubAllGlobals() })

it('首次移动不等待合成帧，去除同坐标回声及迟到事件，保留 Shift 键状态变化', () => {
  const { move, send } = gesture()
  send('pointerrawupdate', 12, 103.8)
  expect(move).toHaveBeenCalledWith({ x: 104, y: -34, horizontal: false })
  send('pointermove', 12, 104.1)
  send('pointerrawupdate', 14, 103.9)
  send('pointermove', 13, 83)
  expect(move).toHaveBeenCalledTimes(1)
  send('pointermove', 16, 104, true)
  expect(move).toHaveBeenLastCalledWith({ x: 104, y: -34, horizontal: true })
  expect(move).toHaveBeenCalledTimes(2)
})

it('普通指针独立可用，忽略其他指针、捕获丢失和结束后的回包', () => {
  const { send, move, stop, release } = gesture()
  send('pointermove', 1, 120)
  send('pointerrawupdate', 2, 125, false, 9)
  expect(move).toHaveBeenCalledTimes(1)
  release()
  send('pointermove', 3, 140)
  expect(move).toHaveBeenCalledTimes(1)
  stop()
  const next = gesture()
  next.stop()
  next.stop()
  next.send('pointerrawupdate', 4, 145)
  next.send('pointermove', 5, 150)
  expect(next.move).not.toHaveBeenCalled()
})

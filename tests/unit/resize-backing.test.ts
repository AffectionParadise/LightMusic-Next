import { EventEmitter } from 'node:events'
import type { BrowserWindow } from 'electron'
import { afterEach, expect, it, vi } from 'vitest'
import { resizeBacking } from '../../src/main/windows/resizeBacking'

const api = vi.hoisted(() => new Map<string, unknown>())
vi.mock('node:module', () => ({
  createRequire: () => () => ({
    load: () => ({
      func:
        (signature: string) =>
        (...args: unknown[]) => {
          const call = api.get(signature.split('(')[0].split(' ').at(-1)!)
          if (typeof call !== 'function') throw Error(signature)
          return call(...args)
        }
    })
  })
}))

afterEach(() => {
  api.clear()
  vi.useRealTimers()
})

function scenario(scale: number, margin: number) {
  vi.useFakeTimers()
  const win = Object.assign(new EventEmitter(), {
    getNativeWindowHandle: () => Buffer.from([1, 0, 0, 0]),
    isFocused: () => true
  })
  const frame = [-1500, 141, -500, 841]
  const write = (b: Buffer, ...values: number[]) => {
    values.forEach((value, i) => b.writeInt32LE(value, i * 4))
    return 1
  }
  const show = vi.fn(() => 1)
  const destroy = vi.fn()
  const unregister = vi.fn()
  const enabled = vi.fn(() => true)
  const native = {
    GetDpiForWindow: () => 96 * scale,
    GetWindowRgnBox: () => 3,
    GetWindowRect: (_: number, b: Buffer) => write(b, ...frame),
    GetClientRect: (_: number, b: Buffer) =>
      write(b, 0, 0, frame[2] - frame[0] - 2 * margin, frame[3] - frame[1] - margin),
    ClientToScreen: (_: number, b: Buffer) => write(b, frame[0] + margin, frame[1]),
    GetWindowDisplayAffinity: (_: number, b: Buffer) => write(b, 0),
    CreateWindowExW: () => 2,
    DestroyWindow: destroy,
    SetWindowPos: show,
    SetWindowRgn: () => 1,
    CreateRoundRectRgn: () => 3,
    SetLayeredWindowAttributes: () => 1,
    DwmRegisterThumbnail: (_: number, __: number, b: Buffer) => {
      b.writeBigUInt64LE(4n)
      return 0
    },
    DwmUpdateThumbnailProperties: () => 0,
    DwmUnregisterThumbnail: unregister
  }
  for (const [key, value] of Object.entries(native)) api.set(key, value)
  resizeBacking(win as unknown as BrowserWindow, enabled)
  const resize = (amount: number) => {
    win.emit(
      'will-resize',
      {},
      { width: (frame[2] - frame[0] + amount) / scale, height: (frame[3] - frame[1] + amount) / scale }
    )
    frame[0] -= amount
    frame[1] -= amount
    win.emit('resize')
  }
  return { win, show, destroy, unregister, enabled, resize }
}

it.each([
  [1, 0],
  [1.25, 9],
  [1.5, 12],
  [1.75, 13],
  [2, 0]
])(
  'projects only the client at %sx, including negative screen coordinates and fast reversals',
  (scale, margin) => {
    const { resize, show, destroy, unregister } = scenario(scale, margin)
    for (let i = 0; i < 5; i++) {
      resize(41)
      resize(-41)
      vi.advanceTimersByTime(12)
    }
    expect(show).toHaveBeenCalledExactlyOnceWith(
      2,
      1,
      -1500 + margin,
      141,
      1000 - 2 * margin,
      700 - margin,
      0x53
    )
    expect(destroy).not.toHaveBeenCalled()
    vi.advanceTimersByTime(52)
    expect(destroy).toHaveBeenCalledExactlyOnceWith(2)
    expect(unregister).toHaveBeenCalledExactlyOnceWith(4n)
  }
)

it('skips native frames and discards a projection after a DPI change', () => {
  const { resize, show, win, destroy } = scenario(1.25, 9)
  api.set('GetWindowRgnBox', () => 0)
  resize(10)
  expect(show).not.toHaveBeenCalled()
  api.set('GetWindowRgnBox', () => 3)
  resize(10)
  expect(show).toHaveBeenCalledOnce()
  api.set('GetDpiForWindow', () => 144)
  win.emit('move')
  expect(destroy).toHaveBeenCalledOnce()
})

it('releases the projection immediately on overshoot, focus loss and close', () => {
  const { resize, win, destroy, enabled, show } = scenario(1.25, 9)
  enabled.mockReturnValue(false)
  resize(24)
  expect(show).not.toHaveBeenCalled()
  enabled.mockReturnValue(true)
  resize(12)
  resize(-13)
  expect(destroy).toHaveBeenCalledTimes(1)
  resize(8)
  win.emit('blur')
  expect(destroy).toHaveBeenCalledTimes(2)
  resize(12)
  win.emit('closed')
  vi.advanceTimersByTime(500)
  expect(destroy).toHaveBeenCalledTimes(3)
})

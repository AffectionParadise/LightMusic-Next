import { expect, it, vi } from 'vitest'
import { empty } from '../../src/shared/model'
import { playbackReadings, watchWindowState } from '../../src/renderer/src/lib/windowState'

function setup() {
  const current = empty()
  let resolve!: (value: typeof current) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<typeof current>((done, fail) => {
    resolve = done
    reject = fail
  })
  const pending = { promise, resolve, reject }
  const order: string[] = []
  const released = vi.fn()
  let push!: (state: typeof current) => void
  const send = vi.fn()
  const ready = vi.fn()
  const stop = watchWindowState({
    initial() {
      order.push('initial')
      return pending.promise
    },
    onState(callback) {
      order.push('subscribe')
      push = callback
      return released
    }
  }, send, ready)
  return { push, send, ready, pending, current, order, released, stop }
}

it('订阅时先请求一次快照，后到的旧快照不覆盖推送，同一会话的设置变化仍可到达', async () => {
  const { push, send, ready, pending, current, order } = setup()
  expect(order).toEqual(['initial', 'subscribe'])
  push({ ...current, session: 2 })
  pending.resolve({ ...current, session: 1 })
  await pending.promise
  expect(send).toHaveBeenCalledOnce()
  push({ ...current, session: 2, playing: true })
  expect(send).toHaveBeenCalledTimes(2)
  expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ session: 2, playing: true }))
  expect(ready).toHaveBeenCalledOnce()
})

it('初始化成功后继续订阅，重复关闭只注销一次', async () => {
  const { push, send, ready, pending, current, released, stop } = setup()
  pending.resolve(current)
  await pending.promise
  push({ ...current, session: 3 })
  stop()
  stop()
  push(current)
  expect(released).toHaveBeenCalledOnce()
  expect(send).toHaveBeenCalledTimes(2)
  expect(ready).toHaveBeenCalledOnce()
})

it('卸载后初始请求与推送都不能写回窗口', async () => {
  const { push, send, ready, pending, current, stop } = setup()
  stop()
  push(current)
  pending.resolve(current)
  await pending.promise
  expect(send).not.toHaveBeenCalled()
  expect(ready).not.toHaveBeenCalled()
})

it('快照失败不影响已收到的推送', async () => {
  const { push, send, ready, pending, current } = setup()
  push(current)
  pending.reject(Error('late'))
  await pending.promise.catch(() => {})
  expect(ready).toHaveBeenCalledOnce()
  expect(send).toHaveBeenCalledOnce()
})

it('切歌后不复用旧缓冲、拖动和频谱，同会话时间为零时仍以时钟为准', () => {
  const state = { session: 2, time: 13, duration: 0 }
  const clock = { session: 1, time: 0, duration: 120, bins: [1], buffering: true, peak: 1 }
  const drag = { session: 1, time: 8 }
  const next = playbackReadings(state, clock, drag, 90)
  expect(next).toMatchObject({ time: 13, total: 90, drag: null, clock: { bins: [], peak: 0 } })
  expect(next.clock.buffering).toBeUndefined()
  expect(playbackReadings({ ...state, session: 1 }, clock, drag))
    .toEqual({ time: 0, total: 120, clock, drag })
})

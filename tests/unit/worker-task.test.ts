import { afterEach, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { task } from '../../src/services/workers/task'

const { create } = vi.hoisted(() => ({ create: vi.fn() }))
vi.mock('node:worker_threads', () => ({ Worker: class { constructor() { return create() } } }))

afterEach(() => {
  vi.useRealTimers()
  create.mockReset()
})

function start() {
  vi.useFakeTimers()
  const worker = Object.assign(new EventEmitter(), { terminate: vi.fn() })
  create.mockReturnValueOnce(worker)
  const ctrl = new AbortController()
  const progress = vi.fn()
  const result = task(new URL(import.meta.url), null, ctrl.signal, undefined, progress)
  return { worker, ctrl, result, progress }
}

it.each(['online', 'timeout', 'exit'])('启动时取消立即拒绝并忽略迟到进度，按 %s 回收线程', async mode => {
  const { worker, ctrl, result, progress } = start()
  ctrl.abort()
  await expect(result).rejects.toBe(ctrl.signal.reason)
  worker.emit('message', { progress: 0.5 })
  expect(progress).not.toHaveBeenCalled()
  expect(worker.terminate).not.toHaveBeenCalled()
  if (mode !== 'timeout') worker.emit(mode)
  vi.advanceTimersByTime(1000)
  worker.emit('online')
  worker.emit('exit')
  expect(worker.terminate).toHaveBeenCalledTimes(mode === 'exit' ? 0 : 1)
  expect(vi.getTimerCount()).toBe(0)
})

it('已启动的线程立即取消，退出后的信号不影响已返回的结果', async () => {
  const first = start()
  first.worker.emit('online')
  first.ctrl.abort()
  expect(first.worker.terminate).toHaveBeenCalledOnce()
  await expect(first.result).rejects.toBe(first.ctrl.signal.reason)
  first.worker.emit('exit')
  const second = start()
  second.worker.emit('online')
  second.worker.emit('message', { progress: 0.25 })
  second.worker.emit('message', 42)
  second.worker.emit('exit')
  second.ctrl.abort()
  expect(second.progress).toHaveBeenCalledExactlyOnceWith(0.25)
  await expect(second.result).resolves.toBe(42)
  expect(second.worker.terminate).not.toHaveBeenCalled()
})

it('在创建前已取消的任务不会启动线程', async () => {
  const signal = AbortSignal.abort()
  await expect(task(new URL(import.meta.url), null, signal)).rejects.toBe(signal.reason)
  expect(create).not.toHaveBeenCalled()
})

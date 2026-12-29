import { expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { scan } from '../../src/main/playback/localConversion'
import { empty } from '../../src/shared/model'

const { worker } = vi.hoisted(() => ({ worker: vi.fn() }))
vi.mock('node:worker_threads', () => ({ Worker: class { constructor() { return worker() } } }))

it.each(['empty', 'error', 'cancel', 'complete', 'invalid'])('扫描工作线程先后次序 %s', async mode => {
  const events = Object.assign(new EventEmitter(), { terminate: vi.fn() })
  worker.mockReturnValueOnce(events)
  const signal = new AbortController()
  const report = vi.fn(), progress = vi.fn()
  const result = scan([], empty().prefs, 'cache', { signal: signal.signal, report, progress })
  events.emit('message', { progress: { scanned: 1 } })
  if (mode === 'complete') events.emit('message', { result: [], reports: {} })
  if (mode === 'invalid') events.emit('message', { result: null, reports: {} })
  if (mode === 'cancel') signal.abort()
  if (mode === 'error') events.emit('error', Error('open'))
  events.emit('exit', 0)
  // 无结果的正常退出也必须结束等待，用下一轮事件循环检测悬空任务。
  const outcome = await Promise.race([
    result.then(() => 'success', () => 'failure'),
    new Promise<string>((resolve) => setImmediate(() => resolve('pending')))
  ])
  expect(outcome).toBe(mode === 'complete' ? 'success' : 'failure')
  events.emit('message', { result: [], reports: {} })
  signal.abort()
  expect(events.terminate).toHaveBeenCalledTimes(mode === 'cancel' || mode === 'invalid' ? 1 : 0)
  expect(progress).toHaveBeenCalledTimes(1)
  expect(report).toHaveBeenCalledTimes(mode === 'complete' ? 1 : 0)
})

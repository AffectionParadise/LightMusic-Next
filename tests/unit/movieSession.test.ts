import { expect, it, vi } from 'vitest'
import { movieSession } from '../../src/renderer/src/features/lyrics/movieSession'
import type { MovieRequest, MovieStatus } from '../../src/shared/lyricMovie'

function pending() {
  let finish!: (status: MovieStatus) => void
  const result = new Promise<MovieStatus>(resolve => { finish = resolve })
  return { result, finish }
}
const options = { format: { frames: 2, fps: 24, height: 720, width: 1280 } }
const painter = () => () => ({ top: 0, repeat: 1, rgba: new Uint8Array(0) })

it('等待取消时收到已完成帧，不再追加、封装或提前解除忙碌', async () => {
  const append = pending(), cancel = pending()
  const call = vi.fn(async ({ type }: MovieRequest): Promise<MovieStatus> =>
    type === 'append' ? append.result : type === 'cancel' ? cancel.result : 'ok')
  const update = vi.fn(), report = vi.fn()
  const session = movieSession(1, call, update, report)
  const task = session.save(options, painter)
  await Promise.resolve()
  const stopping = session.cancel()
  append.finish('ok')
  await task
  await session.save(options, painter)
  expect(update).toHaveBeenLastCalledWith({ stage: 'cancel', done: 0 })
  expect(call.mock.calls.map(([r]) => r.type)).toEqual(['start', 'append', 'cancel'])
  cancel.finish('cancel')
  await stopping
  expect(report).toHaveBeenLastCalledWith('cancel')
  expect(update).toHaveBeenLastCalledWith()
})

it('切歌后旧任务返回时不更新新会话', async () => {
  const start = pending()
  const call = vi.fn(async (r: MovieRequest): Promise<MovieStatus> =>
    r.type === 'start' && r.session === 1 ? start.result : 'ok')
  const update = vi.fn(), report = vi.fn()
  const old = movieSession(1, call, update, report)
  const task = old.save(options, painter)
  old.close()
  const current = movieSession(2, call, update, report)
  await current.save(options, painter)
  start.finish('error')
  await task
  expect(report).toHaveBeenLastCalledWith('ok')
  expect(call.mock.calls.map(([r]) => r.type)).toEqual(['start', 'cancel', 'start', 'append', 'append', 'finish'])
})

it('帧写入失败释放任务并保留实际错误', async () => {
  const call = vi.fn(async (r: MovieRequest): Promise<MovieStatus> => r.type === 'append' ? 'space' : 'ok')
  const update = vi.fn(), report = vi.fn()
  const current = movieSession(2, call, update, report)
  await current.save(options, painter)
  expect(report).toHaveBeenLastCalledWith('space')
  expect(update).toHaveBeenLastCalledWith()
  expect(call.mock.calls.map(([r]) => r.type)).toEqual(['start', 'append', 'cancel'])
})

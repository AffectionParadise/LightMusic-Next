import { expect, it, vi } from 'vitest'

const preview = '../helpers/pv-preview.mjs'
const windows = '../helpers/pv-window.mjs'
const { nextPreviewLines } = await import(preview)
const { originalPvWindow, canRepeatPv, recoverPvWindow } = await import(windows)

it('按首次工程时间检查相邻两次真实换行，包含迟到、恰好压线和循环', () => {
  for (const time of [0, 0.99]) expect(nextPreviewLines(time)).toEqual([[1, 3], [3, 6]])
  for (const time of [1, 1.77, 2.99]) expect(nextPreviewLines(time)).toEqual([[3, 6], [6, 9]])
  expect(nextPreviewLines(3)).toEqual([[6, 9], [9, 13]])
  expect(nextPreviewLines(13)).toEqual([[16, 18], [0, 1]])
  expect(nextPreviewLines(17.99)).toEqual([[0, 1], [1, 3]])
  for (const time of [null, undefined, NaN, -1, 18, Infinity]) expect(() => nextPreviewLines(time)).toThrow()
})

it('只接受仍在原窗口和原渲染进程内的同一份编辑器或预览文档', () => {
  const live = { windowId: 1, webId: 2, pid: 3, origin: 100, ready: 'complete', editor: true, preview: false }
  expect(originalPvWindow(live, live)).toBe(true)
  expect(originalPvWindow(live, { ...live, editor: false, preview: true })).toBe(true)
  for (const invalid of [{ windowId: 4 }, { webId: 4 }, { pid: 4 }, { origin: 120 },
    { editor: false }, { ready: 'loading' }]) expect(originalPvWindow(live, { ...live, ...invalid })).toBe(false)
  expect(originalPvWindow(live, null)).toBe(false)
  expect(originalPvWindow(null, live)).toBe(false)
  expect(originalPvWindow({ ...live, pid: 0 }, { ...live, pid: 0 })).toBe(false)
})

it('连接中断只能完整重开一次指定场景，禁止重做文件导出和已有页面错误的测试', () => {
  for (const entry of ['--matrix', '--redesign', '--preview']) {
    expect(canRepeatPv([entry, '--english', '--day'], undefined, [])).toBe(true)
    expect(canRepeatPv([entry], '1', [])).toBe(false)
    expect(canRepeatPv([entry], undefined, ['页面异常'])).toBe(false)
  }
  for (const args of [[], ['--close'], ['--drop'], ['--publish'], ['--matrix', '--preview'],
    ['--preview', '--project']]) expect(canRepeatPv(args, undefined, [])).toBe(false)
})

it('控制通道没有关闭或原窗口无法确认时，保留首次错误并且不重启应用', async () => {
  const close = vi.fn()
  const probe = vi.fn(async () => false)
  const disconnected = vi.fn(async () => false)
  const params = { error: Error('超时'), session: { disconnected, close }, probe, errors: [] }
  expect(await recoverPvWindow(params)).toBe(false)
  expect(probe).not.toHaveBeenCalled()
  disconnected.mockResolvedValue(true)
  expect(await recoverPvWindow(params)).toBe(false)
  expect(probe).toHaveBeenCalledOnce()
  expect(close).not.toHaveBeenCalled()
})

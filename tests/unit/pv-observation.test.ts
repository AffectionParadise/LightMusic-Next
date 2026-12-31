import { expect, it } from 'vitest'

const preview = '../helpers/pv-preview.mjs'
const windows = '../helpers/pv-window.mjs'
const { nextPreviewLines } = await import(preview)
const { canRepeatPv } = await import(windows)

it('按首次工程时间检查相邻两次真实换行，包含迟到、恰好压线和循环', () => {
  for (const time of [0, 0.99]) expect(nextPreviewLines(time)).toEqual([[1, 3], [3, 6]])
  for (const time of [1, 1.77, 2.99]) expect(nextPreviewLines(time)).toEqual([[3, 6], [6, 9]])
  expect(nextPreviewLines(3)).toEqual([[6, 9], [9, 13]])
  expect(nextPreviewLines(13)).toEqual([[16, 18], [0, 1]])
  expect(nextPreviewLines(17.99)).toEqual([[0, 1], [1, 3]])
  for (const time of [null, undefined, NaN, -1, 18, Infinity]) expect(() => nextPreviewLines(time)).toThrow()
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

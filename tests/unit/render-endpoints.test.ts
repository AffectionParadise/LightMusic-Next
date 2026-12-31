import { afterEach, expect, it, vi } from 'vitest'
import { endpoints } from '../../src/services/media/endpoints'
import { renderEndpoints } from '../../src/services/media/renderEndpoints'

const shell = vi.hoisted(() => vi.fn())
vi.mock('node:child_process', () => ({ execFile: shell }))
vi.mock('../../src/services/media/renderEndpoints', () => ({ renderEndpoints: vi.fn() }))

const original = Object.getOwnPropertyDescriptor(process, 'platform')!
function setPlatform(value: NodeJS.Platform) {
  Object.defineProperty(process, 'platform', { ...original, value })
}
afterEach(() => {
  Object.defineProperty(process, 'platform', original)
  vi.resetAllMocks()
})

it('非 Windows 不枚举，原生查询成功时不启动脚本进程，拔出设备后不沿用旧结果', async () => {
  setPlatform('linux')
  expect(await endpoints()).toEqual([])
  expect(renderEndpoints).not.toHaveBeenCalled()
  setPlatform('win32')
  const device = { id: '{0.0.0.00000000}.{eeeeeeee-0000-0000-0000-111111111111}', label: '耳机' }
  vi.mocked(renderEndpoints).mockReturnValueOnce([device]).mockReturnValueOnce([])
  expect(await endpoints()).toEqual([device])
  expect(await endpoints()).toEqual([])
  expect(shell).not.toHaveBeenCalled()
})

it('原生查询失败时共享一次兼容查询并过滤错误标识', async () => {
  setPlatform('win32')
  const device = { id: '{0.0.0.00000000}.{aaaaaaaa-0000-0000-0000-111111111111}', label: '音箱' }
  vi.mocked(renderEndpoints).mockImplementation(() => { throw Error('unavailable') })
  shell.mockImplementation((_exe, _args, _options, done) => done(null, JSON.stringify([device, { id: 'bad' }])))
  const one = endpoints()
  expect(endpoints()).toBe(one)
  expect(await one).toEqual([device])
  expect(shell).toHaveBeenCalledOnce()
})

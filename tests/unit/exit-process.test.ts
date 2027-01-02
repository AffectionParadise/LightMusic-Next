import { resolve } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { startExitProcess } from '../../src/services/integrations/exitProcess'

const entry = resolve('包含 空格', 'exitAssist.js')
const targets = [{ pid: 421, creationTime: 955.3 }]
afterEach(() => { vi.unstubAllEnvs() })

function api(success = 1) {
  const create = vi.fn((...args: unknown[]) => {
    const result = args[9] as Buffer
    result.writeBigInt64LE(30n)
    result.writeBigInt64LE(32n, 8)
    result.writeUInt32LE(101, 16)
    return success
  })
  return { create, close: vi.fn() }
}

it('退出助手独立启动，不继承父句柄、调试参数或环境中的资料目录', () => {
  vi.stubEnv('SystemRoot', '系统目录')
  vi.stubEnv('LIGHTMUSIC_PROFILE', '不传递的资料目录')
  const system = api()
  const now = Date.now()
  expect(startExitProcess(entry, targets, system)).toBe(101)
  expect(system.create).toHaveBeenCalledOnce()
  const [exe, command, proc, thread, inherit, flags, env, dir, startup] = system.create.mock.calls[0]
  expect([exe, proc, thread, inherit, flags, dir]).toEqual([process.execPath, null, null, 0, 0x08000400, null])
  expect((command as Buffer).toString('utf16le')).toBe(`"${process.execPath}" "${entry}"\0`)
  expect((startup as Buffer).readUInt32LE()).toBe(104)
  expect((startup as Buffer).readUInt32LE(60)).toBe(1)
  expect((startup as Buffer).readUInt16LE(64)).toBe(0)
  const fields = (env as Buffer).toString('utf16le').split('\0')
  expect(fields).toEqual(['ELECTRON_RUN_AS_NODE=1', expect.stringMatching(/^LIGHTMUSIC_EXIT_ASSIST=/), 'SystemRoot=系统目录', '', ''])
  const request = JSON.parse(fields[1].slice(fields[1].indexOf('=') + 1))
  expect(request).toEqual({ owner: process.pid, started: expect.any(Number), targets })
  expect(request.started).toBeGreaterThanOrEqual(now)
  expect(request.started).toBeLessThanOrEqual(Date.now())
  expect(system.close.mock.calls).toEqual([[32n], [30n]])
})

it('入口非法或启动失败时不读取进程信息，也不关闭未取得的句柄', () => {
  const system = api(0)
  vi.stubEnv('SystemRoot', '')
  expect(startExitProcess(entry, targets, system)).toBeUndefined()
  vi.stubEnv('SystemRoot', '系统目录')
  for (const invalid of ['exitAssist.js', entry + '"', entry + '\0更多'])
    expect(startExitProcess(invalid, targets, system)).toBeUndefined()
  expect(system.create).not.toHaveBeenCalled()
  expect(startExitProcess(entry, targets, system)).toBeUndefined()
  expect(system.create).toHaveBeenCalledOnce()
  expect(system.close).not.toHaveBeenCalled()
})

it('主线程句柄释放异常时仍会关闭进程句柄，不再次启动', () => {
  const system = api()
  vi.stubEnv('SystemRoot', '系统目录')
  system.close.mockImplementationOnce(() => { throw Error('模拟释放失败') })
  expect(() => startExitProcess(entry, targets, system)).toThrow('模拟释放失败')
  expect(system.create).toHaveBeenCalledOnce()
  expect(system.close.mock.calls).toEqual([[32n], [30n]])
})

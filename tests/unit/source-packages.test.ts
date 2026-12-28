import { createHash } from 'node:crypto'
import { zipSync } from 'fflate'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { sourceArchive, sourceJobs, sourceLocation, scriptLimit } from '../../src/services/integrations/sourcePackages'
import { downloadLxScript, capabilities, LxImportError } from '../../src/services/integrations/lx'
import { commandSchema } from '../../src/main/commands'

vi.mock('../../src/services/integrations/lx', async original => ({
  ...await original<typeof import('../../src/services/integrations/lx')>(),
  downloadLxScript: vi.fn()
}))

const base = 'https://hebijunge.github.io/musicfree-plugins/'
const bytes = Buffer.from('module.exports = {}')
const sha256 = createHash('sha256').update(bytes).digest('hex')
const jobs = (plugins: unknown[]) => sourceJobs({ plugins }, new AbortController().signal)
describe('音源包导入边界', () => {
  beforeEach(() => {
    // 不能返回模拟函数，否则 Vitest 会在用例结束时将它作为清理回调再次调用。
    vi.mocked(downloadLxScript).mockReset().mockResolvedValue({ bytes, name: 'a.js' })
  })
  it('从清单恢复相对路径，区分澜音两个版本', async () => {
    const items = jobs([
      { id: 'ceru.qq', file: 'qq.ceru.js' },
      { id: 'ceru.qq', file: 'v3/qq.ceru.js', manifestVersion: 3 }
    ])
    for (const item of items) await item.load()
    expect(vi.mocked(downloadLxScript).mock.calls.map(([u]) => u)).toEqual([
      base + 'ceru-plugins/qq.ceru.js', base + 'ceru-plugins/v3/qq.ceru.js'
    ])
  })
  it('拒绝嵌套订阅、非公网链接和越界文件', async () => {
    for (const item of jobs([
      { id: 'ceru.qq', file: '../../qq.ceru.js' },
      { url: 'http://127.0.0.1/file.js' },
      { url: 'https://localhost:8888/api' }
    ])) await expect(item.load()).rejects.toThrow()
    expect(downloadLxScript).not.toHaveBeenCalled()
    expect(() => jobs([])).toThrow('subscription')
    expect(() => jobs(Array(257).fill({ url: base + 'a.js' }))).toThrow('subscription')
    vi.mocked(downloadLxScript).mockResolvedValueOnce({ bytes: Buffer.from('{"plugins":[]}'), name: 'a.json' })
    await expect(jobs([{ url: base + 'a.json' }])[0].load()).rejects.toThrow('subscription')
  })
  it('断线最多重试一次，永久错误和取消立即停止', async () => {
    const mock = vi.mocked(downloadLxScript)
    const url = base + 'a.js'
    const [item] = jobs([{ url }])
    mock.mockRejectedValueOnce(Object.assign(Error(), { code: 'ECONNRESET' }))
    await expect(item.load()).resolves.toEqual([{ name: 'a.js', bytes }])
    expect(mock).toHaveBeenCalledTimes(2)
    mock.mockClear().mockRejectedValueOnce(new LxImportError('download', 404))
    await expect(item.load()).rejects.toThrow('download')
    expect(mock).toHaveBeenCalledTimes(1)
    mock.mockClear().mockRejectedValue(new LxImportError('download', 503))
    await expect(item.load()).rejects.toThrow('download')
    expect(mock).toHaveBeenCalledTimes(2)
    mock.mockClear()
    await expect(sourceJobs({ plugins: [{ url }] }, AbortSignal.abort())[0].load()).rejects.toThrow()
    expect(mock).not.toHaveBeenCalled()
  })
  it('按原始文件字节校验摘要，不执行不匹配的文件', async () => {
    const url = base + 'plugins/qq-source.plugin.js'
    const [valid, bad] = jobs([{ url, sha256 }, { url, sha256: '0'.repeat(64) }])
    await expect(valid.load()).resolves.toEqual([{ name: 'a.js', bytes }])
    await expect(bad.load()).rejects.toThrow('checksum')
    expect(() => jobs([{ url, sha256: 'xyz' }])).toThrow('subscription')
  })
  it('MyGo 原始文件连接中断时只向同仓库同分支请求同一文件', async () => {
    const mock = vi.mocked(downloadLxScript)
    mock.mockRejectedValueOnce(Object.assign(Error(), { code: 'ECONNRESET' }))
    const [mygo] = sourceJobs({
      id: 'hebijunge-sources', main: 'index.js', version: '1', name: 'MyGo',
      repository: 'https://github.com/hebijunge/mygo-music-plugin'
    }, new AbortController().signal)
    await expect(mygo.load()).resolves.toMatchObject([{ version: '1', bytes }])
    expect(mock.mock.calls.map(([url]) => url)).toEqual([
      'https://raw.githubusercontent.com/hebijunge/mygo-music-plugin/master/index.js',
      'https://api.github.com/repos/hebijunge/mygo-music-plugin/contents/index.js?ref=master'
    ])
  })
  it('仅映射约定的仓库地址，拒绝任意安装协议', () => {
    const path = 'baka-plugins/qq.js'
    expect(sourceLocation('https://example.org/https://raw.githubusercontent.com/hebijunge/musicfree-plugins/master/' + path)).toBe(base + path)
    expect(sourceLocation('mygo-music://install-plugin?repo=hebijunge/mygo-music-plugin')).toMatch(/\/plugin\.json$/)
    expect(() => sourceLocation('mygo-music://install-plugin?repo=other/repo')).toThrow()
    expect(sourceLocation('https://example.org/sources.js')).toBe('https://example.org/sources.js')
  })
  it('流式读取离线包，拒绝路径穿越、截断和超限展开', () => {
    const zip = (name: string, b = bytes) => Buffer.from(zipSync({ [name]: b }))
    expect(sourceArchive(zip('group/test.js'))).toEqual([{ name: 'test.js', bytes }])
    expect(() => sourceArchive(zip('../test.js'))).toThrow('format')
    expect(() => sourceArchive(zip('test.js').subarray(0, 18))).toThrow()
    expect(() => sourceArchive(zip('test.js', Buffer.alloc(scriptLimit + 1)))).toThrow('size')
  })
  it('汽水采用独立编号，取消导入不接受额外参数', () => {
    const provider = { type: 'music', actions: ['musicUrl'], qualitys: ['128k'] }
    expect(capabilities({ qs: provider })).toEqual({ qs: ['128k'] })
    expect(commandSchema.safeParse({ type: 'lxCancel' }).success).toBe(true)
    expect(commandSchema.safeParse({ type: 'lxCancel', url: base }).success).toBe(false)
  })
})

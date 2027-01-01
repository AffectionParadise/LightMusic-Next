import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

const path = '../helpers/folia-companion-sample.mjs'
const { companionStage, sampleCompanion, companionHost, nextCompanionSession } = await import(path)

it('只有失败后的下一组才接受自动重播后的新会话，保留首次失败并拒绝其他歌曲', () => {
  const previous = { status: 'fail', error: '恢复播放超时', sessionChanged: false }
  const current = { session: 2, queue: [{ id: 'a', key: 'k' }], current: 'k', duration: 24,
    lines: [{ roman: 'sora' }], playing: false }
  expect(nextCompanionSession({ status: 'pass' }, 1, current)).toBe(1)
  expect(nextCompanionSession(previous, 2, current)).toBe(2)
  expect(previous.sessionChanged).toBe(false)
  for (const patch of [{ current: 'other' }, { lines: [] }, { playing: true }, { session: 0 }, { duration: 0 }])
    expect(() => nextCompanionSession(previous, 1, { ...current, ...patch })).toThrow('基准歌词已变化')
  expect(nextCompanionSession(previous, 1, current)).toBe(2)
  expect(previous).toEqual({ status: 'fail', error: '恢复播放超时', sessionChanged: true })
})

function fixture() {
  let time = 0
  const host = { isDetached: vi.fn(() => false) }
  const media = vi.fn(() => ({ clock: 2.5, layout: '' }))
  const handle = { contentFrame: vi.fn(() => host), evaluate: vi.fn((_fn: unknown, args?: unknown): boolean | ReturnType<typeof media> => args ? media() : true), dispose: vi.fn() }
  const options = {
    frame: { elementHandle: vi.fn(() => handle) }, deadline: 2000, now: () => time, moving: false,
    media, verify: vi.fn(), missing: vi.fn(),
    inspect: vi.fn(() => ({ error: '' })), wait: vi.fn((ms: number) => { time += ms })
  }
  return { host, handle, options, run: () => sampleCompanion(options) }
}

it('加载超时时仅记录内嵌舞台计数，不暴露歌词与错误内容', async () => {
  const file = '../helpers/folia-gpu.mjs'
  const { liziLoadState } = await import(file)
  const window = {
    __stage: () => ({ text: '词', err: '异常内容', lines: 3, frames: 8, gl: true }),
    __foliaDraws: { gl2: 16, lost: 1, failed: 2 }
  }
  expect(runInNewContext('(' + liziLoadState.toString() + ')()', { window })).toEqual({
    init: true, gl: true, frames: 8, draws: 16, lost: 1, failed: 2, error: true
  })
  expect(runInNewContext('(' + liziLoadState.toString() + ')()', { window: {} })).toBeUndefined()
})

it('暂停时在原窗口监听一次变更，重新读完整画面，未更新和播放中仍直接报错', async () => {
  const source = readFileSync('tests/e2e/folia-companions.mjs', 'utf8')
  const code = source.slice(source.indexOf('function inspectStage('), source.indexOf('function inspectLong('))
  const visible = () => true
  const image = {
    matches: () => false, closest: () => null, checkVisibility: visible,
    getBoundingClientRect: () => ({ width: 15, height: 15, left: 0, top: 0, right: 15, bottom: 15 })
  }
  const stage = { dataset: { mode: 'tune' }, checkVisibility: visible, querySelector: () => null, querySelectorAll: () => [image] }
  const cap = {
    dataset: { mode: 'tune', requested: 'tune', line: '0', original: '旧', progress: '87.5', wordIndex: '1' },
    parentElement: {}, checkVisibility: visible, querySelectorAll: () => []
  }
  const disconnect = vi.fn()
  const observe = vi.fn()
  let changed!: (records: { target: unknown }[]) => void, expired!: () => void
  const inspect = runInNewContext(code + '\ninspectStage', {
    innerWidth: 500, innerHeight: 400,
    document: { querySelector: (key: string) => key === '#stage' ? stage : cap },
    MutationObserver: class {
      constructor(handler: typeof changed) { changed = handler }
      observe = observe
      disconnect = disconnect
    },
    clearTimeout: vi.fn(), setTimeout: (callback: () => void) => { expired = callback }
  })
  const args = { id: 'tune', requested: 'tune', time: 2.5 }
  expect(inspect({ ...args, moving: true }).error).toContain('主词未同步')
  const first = inspect(args)
  cap.dataset.original = '空'
  changed([{ target: cap }])
  expect((await first).error).toContain('主词进度')
  const second = inspect(args)
  expired()
  expect((await second).error).toContain('主词进度')
  expect(disconnect).toHaveBeenCalledTimes(2)

  // 两个位置都是 75%，仅看百分比会误把第二个字当作回跳后的第一个字。
  cap.dataset.original = '山川'
  cap.dataset.progress = '75'
  const back = inspect({ ...args, input: { main: '山川', wordSplit: 3 } })
  expect(observe).toHaveBeenLastCalledWith(cap.parentElement, expect.objectContaining({
    attributeFilter: expect.arrayContaining(['data-word-index'])
  }))
  changed([{ target: stage }])
  expect(disconnect).toHaveBeenCalledTimes(2)
  changed([{ target: cap }])
  expect(await back).toMatchObject({ error: '主词字序 1 / 0', caption: { wordIndex: '1' } })
  expect(disconnect).toHaveBeenCalledTimes(3)
})

it('暂停时只复读同一副轨，播放时每帧重新配对音频', async () => {
  const { options, handle, run } = fixture()
  options.inspect.mockReturnValueOnce({ error: '等待字幕' })
  expect(await run()).toMatchObject({ error: '', before: { clock: 2.5 }, after: { clock: 2.5 } })
  expect(options.inspect).toHaveBeenCalledTimes(2)
  expect(options.media).toHaveBeenCalledTimes(2)
  expect(options.frame.elementHandle).toHaveBeenCalledWith({ timeout: 2000 })
  options.moving = true
  options.inspect.mockReturnValueOnce({ error: '等待字幕' })
  expect(await run()).toMatchObject({ error: '等待字幕' })
  expect(options.inspect).toHaveBeenCalledTimes(3)
  expect(options.media).toHaveBeenCalledTimes(4)
  expect(handle.dispose).toHaveBeenCalledTimes(2)
})

it('同一动效仅复用有效连接，每次重新配对；原元素退休后重新查找并在结束时释放', async () => {
  const { handle, options } = fixture()
  {
    await using stage = companionStage()
    const read = () => sampleCompanion({ ...options, stage })
    await read()
    await read()
    expect(options.frame.elementHandle).toHaveBeenCalledOnce()
    expect(options.media).toHaveBeenCalledTimes(4)
    expect(options.inspect).toHaveBeenCalledTimes(2)
    expect(handle.dispose).not.toHaveBeenCalled()
    handle.evaluate.mockImplementationOnce(() => false)
    expect(await read()).toMatchObject({ error: '舞台文档已切换' })
    expect(options.inspect).toHaveBeenCalledTimes(2)
    expect(handle.dispose).toHaveBeenCalledOnce()
    await read()
    expect(options.frame.elementHandle).toHaveBeenCalledTimes(2)
  }
  expect(handle.dispose).toHaveBeenCalledTimes(2)
})

it('播放中单帧未对齐仍报告错误，下一帧只复用连接并重读全部数据', async () => {
  const { options, handle } = fixture()
  await using stage = companionStage()
  const read = () => sampleCompanion({ ...options, stage, moving: true })
  options.inspect.mockReturnValueOnce({ error: '画面仍在上一帧' })
  expect(await read()).toMatchObject({ error: '画面仍在上一帧' })
  expect(await read()).toMatchObject({ error: '' })
  expect(options.frame.elementHandle).toHaveBeenCalledOnce()
  expect(options.inspect).toHaveBeenCalledTimes(2)
  expect(options.media).toHaveBeenCalledTimes(4)
  handle.evaluate.mockImplementationOnce(() => false)
  expect(await read()).toMatchObject({ error: '舞台文档已切换' })
  expect(handle.dispose).toHaveBeenCalledOnce()
  expect(options.inspect).toHaveBeenCalledTimes(2)
})

it('缓存连接的校验耗时也计入截止时间，并释放过期连接', async () => {
  const { handle, options } = fixture()
  await using stage = companionStage()
  await sampleCompanion({ ...options, stage })
  handle.evaluate.mockImplementationOnce(() => { options.wait(2000); return true })
  expect(await sampleCompanion({ ...options, stage })).toMatchObject({ error: '超过副轨采样时限', step: '音频前读' })
  expect(handle.dispose).toHaveBeenCalledOnce()
  expect(options.inspect).toHaveBeenCalledOnce()
})

it('复读间隙卸载时不再访问旧文档，下次重新取样', async () => {
  const { options, host, handle, run } = fixture()
  options.inspect.mockReturnValueOnce({ error: '等待字幕' })
  options.wait.mockImplementationOnce(() => { host.isDetached.mockReturnValue(true) })
  expect(await run()).toMatchObject({ error: '舞台文档已切换' })
  expect(options.inspect).toHaveBeenCalledTimes(1)
  expect(handle.dispose).toHaveBeenCalledTimes(1)
  host.isDetached.mockReturnValue(false)
  expect(await run()).toMatchObject({ error: '' })
  expect(options.frame.elementHandle).toHaveBeenCalledTimes(2)
})

it('已连接但不再是当前就绪舞台的元素不能通过', async () => {
  const { handle, run } = fixture()
  const frame = { isConnected: true }
  vi.stubGlobal('document', { querySelector: () => frame })
  try {
    expect(await companionHost(frame)).toBe(true)
    expect(await companionHost({ ...frame })).toBe(false)
    frame.isConnected = false
    expect(await companionHost(frame)).toBe(false)
  } finally {
    vi.unstubAllGlobals()
  }
  handle.evaluate.mockImplementationOnce(() => false)
  expect(await run()).toMatchObject({ error: '舞台文档已切换' })
  expect(handle.dispose).toHaveBeenCalledOnce()
})

it('只重试文档切换异常，真实断言失败仍抛出且释放句柄', async () => {
  const { options, handle, run } = fixture()
  options.inspect.mockImplementationOnce(() => { throw Error('Execution context was destroyed') })
  expect(await run()).toMatchObject({ error: '舞台文档已切换' })
  options.inspect.mockImplementationOnce(() => { throw Error('布局异常') })
  await expect(run()).rejects.toThrow('布局异常')
  expect(handle.dispose).toHaveBeenCalledTimes(2)
})

it('原期限耗尽后不查找新文档，晚到的有效读数也不能算通过', async () => {
  const { options, handle, run } = fixture()
  options.verify.mockImplementationOnce(() => { options.wait(2000) })
  expect(await run()).toMatchObject({ error: '超过副轨采样时限' })
  expect(await run()).toMatchObject({ error: '超过副轨采样时限' })
  expect(options.frame.elementHandle).toHaveBeenCalledOnce()
  expect(handle.dispose).toHaveBeenCalledOnce()
})

it('音频后读期间被替换或宿主遮挡，都不能计为通过', async () => {
  const { options, run } = fixture()
  options.media.mockReturnValueOnce({ clock: 2.5, layout: '' }).mockReturnValueOnce({ clock: 2.5, layout: '字幕超出播放页' })
  expect(await run()).toMatchObject({ error: '字幕超出播放页' })
  let active = true
  const frame = { isConnected: true }
  vi.stubGlobal('document', { querySelector: () => active ? frame : undefined })
  vi.stubGlobal('window', { light: { initial: async () => { active = false; return {} } } })
  try {
    expect(await companionHost(frame, {})).toBeNull()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('区分晚到的正确读数和真实副轨不符，两者都保留超时', async () => {
  const { options, run } = fixture()
  options.inspect.mockImplementationOnce(() => { options.wait(2011); return { error: '翻译不同步' } })
  expect(await run()).toMatchObject({ error: '超过副轨采样时限', step: expect.stringContaining('翻译不同步') })
})

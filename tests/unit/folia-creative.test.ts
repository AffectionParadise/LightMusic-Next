import { afterEach, expect, it, vi } from 'vitest'

const { composeProject, projectKey, decodePromptFont, watchProject, previewFrameTime } = await vi.importActual<{
  previewFrameTime(ctx: { staticMode: boolean; lines: { startTime: number; endTime: number }[]; getLineIndex(): number }, time: number): number
  projectKey(seed?: string | null): string
  composeProject(base: object, edits?: object): object
  decodePromptFont(file: Pick<File, 'name' | 'size' | 'arrayBuffer'>): Promise<unknown>
  watchProject(storage: { get(key: string): Promise<unknown> }, seed: string, update: (value: unknown) => void): () => void
}>('../../src/folia/creativeAssets.js')

afterEach(() => vi.unstubAllGlobals())

it('文字 PV 静态预览避开句首过渡，不更改动态播放、较晚定位或句间空白', () => {
  const ctx = { staticMode: true, lines: [{ startTime: 3, endTime: 6 }], getLineIndex: () => 0 }
  expect(previewFrameTime(ctx, 3.0145)).toBe(3.5)
  for (const time of [2.99, 3.8, 6, 6.1]) expect(previewFrameTime(ctx, time)).toBe(time)
  expect(previewFrameTime({ ...ctx, staticMode: false }, 3.0145)).toBe(3.0145)
  expect(previewFrameTime({ ...ctx, lines: [] }, 3)).toBe(3)
  ctx.lines.push({ startTime: 3.25, endTime: 4 })
  expect(previewFrameTime(ctx, 3)).toBeCloseTo(3.1)
  ctx.lines[0].endTime = 3.05
  expect(previewFrameTime(ctx, 3)).toBeCloseTo(3.02)
  ctx.lines[0].endTime = 3
  expect(previewFrameTime(ctx, 3)).toBe(3)
  ctx.lines[0].endTime = Number.NaN
  expect(previewFrameTime(ctx, 3)).toBe(3)
})

it('单曲编排只覆盖编辑项，保留当前歌词、时序、主题和演出默认值', () => {
  const song = { lyrics: '当前行', colors: { bg: '#123456' }, fx: { flash: true }, seed: 42 }
  expect(composeProject(song)).toBe(song)
  expect(composeProject(song, {
    lyrics: '旧行', playRes: 2160, playFps: 24, timing: {}, plan: [], style: 'mint', seed: 7,
    colors: { enabled: false, bg: '#abcdef' }, fx: { motion: 0.6 }, overrides: { 1: { cam: 'push' } }
  })).toEqual({
    ...song, style: 'mint', seed: 7, fx: { flash: true, motion: 0.6 }, overrides: { 1: { cam: 'push' } }
  })
  expect(composeProject(song, { colors: { enabled: true, fg: '#ffffff' } })).toMatchObject({
    colors: { bg: '#123456', enabled: true, fg: '#ffffff', accentOn: true }
  })
  expect(song.colors).toEqual({ bg: '#123456' })
  expect(projectKey(null)).toBe(projectKey())
  expect(projectKey('demo')).not.toBe(projectKey())
})

it('字体在读取字节前拒绝空文件、超限和错误后缀，解码失败不会返回可保存的值', async () => {
  const arrayBuffer = vi.fn(async () => new ArrayBuffer(8))
  for (const [name, size] of [['empty.ttf', 0], ['large.woff', 24 * 1024 * 1024 + 1], ['font.ttf.exe', 8]] as const)
    await expect(decodePromptFont({ name, size, arrayBuffer })).rejects.toThrow('font-input')
  expect(arrayBuffer).not.toHaveBeenCalled()
  vi.stubGlobal('FontFace', class {
    async load() { throw new Error('invalid-glyphs') }
  })
  await expect(decodePromptFont({ name: 'a.OTF', size: 8, arrayBuffer })).rejects.toThrow('invalid-glyphs')
  expect(arrayBuffer).toHaveBeenCalledTimes(1)
})

it('编排通知只重新读取本曲，忽略过期读取、已关闭的舞台和无关字体通知', async () => {
  const pending: Array<(value: unknown) => void> = []
  const storage = { get: vi.fn((key: string) => key === 'pv:export' ? Promise.resolve(undefined)
    : new Promise<unknown>(resolve => pending.push(resolve))) }
  const update = vi.fn()
  const close = vi.fn()
  const channel = { onmessage: (_event: { data: string }) => {}, close }
  vi.stubGlobal('BroadcastChannel', class { constructor() { return channel } })
  const stop = watchProject(storage, 'track', update)
  channel.onmessage({ data: 'prompt' })
  expect(storage.get.mock.calls).toEqual([['pv:export'], [projectKey('track')]])
  channel.onmessage({ data: 'kinetic' })
  expect(storage.get).toHaveBeenLastCalledWith(projectKey('track'))
  pending[1]({ seed: 2 })
  pending[0]({ seed: 1 })
  await Promise.resolve()
  await Promise.resolve()
  expect(update.mock.calls).toEqual([[{ seed: 2 }]])
  channel.onmessage({ data: 'kinetic' })
  stop()
  pending[2](undefined)
  await Promise.resolve()
  await Promise.resolve()
  expect(update).toHaveBeenCalledTimes(1)
  expect(close).toHaveBeenCalledTimes(1)
})

import { afterEach, expect, it, vi } from 'vitest'
import { resetFoliaAi } from '../../src/main/integrations/foliaAi'
import { foliaCommand, restoreFoliaConnection } from '../../src/main/integrations/foliaCommands'
import type { FoliaPair } from '../../src/shared/foliaAi'
import { empty } from '../../src/shared/model'

const pair: FoliaPair = {
  light: {
    name: '白昼',
    mode: 'LIGHT',
    background: '#ffffff',
    textPrimary: '#161616',
    accent: '#225599',
    lyricHighlight: '#111111',
    spectrum: '#225599'
  },
  dark: {
    name: '夜晚',
    mode: 'DARK',
    background: '#111111',
    textPrimary: '#ffffff',
    accent: '#bbccff',
    lyricHighlight: '#eeeeee',
    spectrum: '#bbccff'
  }
}
const save = { type: 'saveSongTheme', track: 'a', session: 13, theme: pair.light, pair } as const
const configure = {
  type: 'foliaAiConfigure',
  endpoint: 'https://example.invalid',
  model: 'demo',
  enabled: true,
  autoTheme: true,
  autoSegmentation: false,
  dailyLimit: 100,
  apiKey: 'runtime-only-sample'
} as const
const generate = { type: 'foliaAiGenerate', track: 'a', session: 13, task: 'theme', auto: true } as const

function fixture() {
  const s = empty()
  s.queue = [{ key: 'playing', id: 'a' }]
  s.current = 'playing'
  s.tracks.a = { id: 'a', title: '样本', artist: '', album: '', duration: 8, format: 'wav' }
  s.playing = true
  s.session = save.session
  s.lines = [{ time: 1, text: '示例文本', words: [] }]
  s.prefs.songThemes = {}
  s.prefs.songThemeMode = 'off'
  const effects = { persist: vi.fn(), refresh: vi.fn(), applyTheme: vi.fn() }
  const run = async (c: Parameters<typeof foliaCommand>[1]) => JSON.parse(await foliaCommand(s, c, effects))
  // 仅替换网络边界，让请求解析、权限复查和保存逻辑均走实际实现。
  const request = vi.fn<() => Promise<Response>>()
  vi.stubGlobal('fetch', request)
  return { s, effects, run, request }
}

afterEach(() => {
  vi.unstubAllGlobals()
  resetFoliaAi()
})

it('手动保存双配色按指定外观写入，只在勾选应用时更新全局主题', async () => {
  const { s, effects, run } = fixture()
  const original = s.prefs.theme
  expect(await run(save)).toEqual({ ok: true })
  const id = s.prefs.songThemes.a
  expect(id).toBeTruthy()
  expect(s.themes).toMatchObject([{ id, zh: '白昼', mode: 'LIGHT', folia: pair, category: 'folia-song' }])
  expect(s.prefs.songThemeMode).toBe('manual')
  expect(s.prefs.theme).toBe(original)
  expect(effects.applyTheme).not.toHaveBeenCalled()
  expect(effects.refresh).toHaveBeenCalledTimes(1)
  expect(await run({ ...save, theme: pair.dark, apply: true })).toEqual({ ok: true })
  expect(s.themes).toMatchObject([{ id, zh: '夜晚', mode: 'DARK' }])
  expect(s.prefs.theme).toBe(id)
  expect(effects.applyTheme).toHaveBeenCalledExactlyOnceWith(id)
  expect(effects.refresh).toHaveBeenCalledTimes(2)
})

it('重存主题时保留其他歌曲仍在使用的原主题', async () => {
  const { s, run } = fixture()
  await run(save)
  const previous = s.prefs.songThemes.a
  s.prefs.songThemes.b = previous
  expect(await run({ ...save, theme: pair.dark })).toEqual({ ok: true })
  expect(s.prefs.songThemes.b).toBe(previous)
  expect(s.prefs.songThemes.a).not.toBe(previous)
  expect(s.themes).toMatchObject([
    { id: previous, zh: '白昼' },
    { id: s.prefs.songThemes.a, zh: '夜晚' }
  ])
})

it.each(['会话过期', '隐私会话', '私密曲目', '隐私偏好', '视频'] as const)(
  '%s 时拒绝保存且不触发应用',
  async (reason) => {
    const { s, run, effects } = fixture()
    if (reason === '会话过期') s.session++
    if (reason === '隐私会话') s.privateSession = true
    if (reason === '私密曲目') s.privateTrack = true
    if (reason === '隐私偏好') s.prefs.historyPrivate = true
    if (reason === '视频') s.tracks.a.video = true
    expect(await run({ ...save, apply: true })).toMatchObject({ ok: false, code: 'unavailable' })
    expect(s.themes).toEqual([])
    expect(s.prefs.songThemes).toEqual({})
    expect(effects.refresh).not.toHaveBeenCalled()
    expect(effects.applyTheme).not.toHaveBeenCalled()
  }
)

it('未选中的另一套配色也必须可读，单套低对比度同样不能落库', async () => {
  const { s, run, effects } = fixture()
  const dark = { ...pair.dark, textPrimary: pair.dark.background }
  const failure = { ok: false, code: 'contrast' }
  expect(await run({ ...save, pair: { ...pair, dark } })).toMatchObject(failure)
  expect(await run({ ...save, pair: undefined, theme: dark })).toMatchObject(failure)
  expect(s.themes).toEqual([])
  expect(effects.refresh).not.toHaveBeenCalled()
})

it('配置保留协议与自动化选项，恢复时不能从偏好读回密钥', async () => {
  const { s, run, effects } = fixture()
  const expected = {
    endpoint: configure.endpoint,
    model: 'demo',
    enabled: true,
    provider: 'gemini',
    autoTheme: true,
    autoSegmentation: true,
    dailyLimit: 100
  }
  const result = await run({ ...configure, provider: 'gemini', autoSegmentation: true })
  expect(result).toMatchObject({ ...expected, hasKey: true })
  expect(JSON.stringify([result, s.prefs])).not.toContain(configure.apiKey)
  expect(effects.persist).toHaveBeenCalledTimes(1)
  expect(effects.refresh).toHaveBeenCalledTimes(1)
  resetFoliaAi()
  restoreFoliaConnection(s.prefs)
  expect(await run({ type: 'foliaAiStatus' })).toMatchObject({ ...expected, hasKey: false })
})

it('未设置自动任务限额时原配置保持不变，恢复无效旧配置时清空运行时密钥', async () => {
  const { s, run, effects } = fixture()
  await run(configure)
  const prior = structuredClone(s.prefs)
  expect(await run({ ...configure, model: 'new', dailyLimit: 0 })).toMatchObject({
    ok: false,
    code: 'quota'
  })
  expect(s.prefs).toEqual(prior)
  expect(effects.persist).toHaveBeenCalledTimes(1)
  expect(effects.refresh).toHaveBeenCalledTimes(1)
  s.prefs.foliaAiEndpoint = 'invalid'
  restoreFoliaConnection(s.prefs)
  expect(s.prefs.foliaAiEnabled).toBe(false)
  expect(await run({ type: 'foliaAiStatus' })).toMatchObject({
    enabled: false,
    hasKey: false,
    endpoint: ''
  })
})

function response(value: FoliaPair) {
  return Response.json({ choices: [{ message: { content: JSON.stringify(value) } }] })
}

it('手动生成只返回草稿，自动生成按当前外观保存一次且不改全局主题', async () => {
  const { s, run, request, effects } = fixture()
  await run(configure)
  effects.refresh.mockClear()
  request.mockImplementation(async () => response(pair))
  s.dark = true
  expect(await run({ ...generate, auto: false })).toMatchObject({ ok: true, pair, theme: pair.dark })
  expect(s.themes).toEqual([])
  expect(effects.refresh).not.toHaveBeenCalled()
  expect(await run(generate)).toEqual({ ok: true })
  expect(s.themes).toMatchObject([{ id: s.prefs.songThemes.a, zh: '夜晚', folia: pair }])
  expect(effects.refresh).toHaveBeenCalledTimes(1)
  expect(effects.applyTheme).not.toHaveBeenCalled()
  expect(request).toHaveBeenCalledTimes(2)
})

it('自动生成期间用户固定当前主题时丢弃迟到结果，不计入失败历史', async () => {
  const { s, run, request, effects } = fixture()
  await run(configure)
  effects.refresh.mockClear()
  request.mockImplementation(async () => {
    s.prefs.songThemeMode = 'custom'
    return response(pair)
  })
  expect(await run(generate)).toMatchObject({ ok: false, code: 'stale' })
  expect(await run({ type: 'foliaAiStatus' })).toMatchObject({ failures: [] })
  expect(s.themes).toEqual([])
  expect(effects.refresh).not.toHaveBeenCalled()
})

it('自动保存容量不足时不部分写入，只登记一次失败', async () => {
  const { s, run, request, effects } = fixture()
  await run(configure)
  effects.refresh.mockClear()
  s.prefs.songThemes = Object.fromEntries(Array.from({ length: 256 }, (_, i) => ['item' + i, 'fixed']))
  request.mockResolvedValue(response(pair))
  expect(await run(generate)).toMatchObject({ ok: false, code: 'capacity' })
  expect(await run({ type: 'foliaAiStatus' })).toMatchObject({
    failures: [{ task: 'theme', code: 'capacity' }]
  })
  expect(s.themes).toEqual([])
  expect(s.prefs.songThemes).not.toHaveProperty('a')
  expect(effects.refresh).not.toHaveBeenCalled()
})

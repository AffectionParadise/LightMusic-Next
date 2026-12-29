import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { empty, type Local } from '../../src/shared/model'
import type { SourceProbe } from '../../src/shared/quality'
import { createRenditions } from '../../src/main/playback/renditions'

const { inspect, loadLyrics, display, probe, alternative } = vi.hoisted(() => ({
  inspect: vi.fn(), loadLyrics: vi.fn(), display: vi.fn(), probe: vi.fn(), alternative: vi.fn()
}))
vi.mock('../../src/main/work', () => ({ displayLyrics: display }))
vi.mock('../../src/main/library/library', () => ({ publicInfo: (track: Local) => track }))
vi.mock('../../src/main/playback/media', () => ({ playbackStream: probe }))
vi.mock('../../src/core/sourceQuality', () => ({ inspectSourceQuality: inspect }))
vi.mock('../../src/services/online', () => ({
  lyrics: loadLyrics, alternatives: alternative, mediaIssue: () => '旧失败',
  qualityLabel: () => '320 kbps', deliveredSource: () => 'NC'
}))

beforeEach(() => {
  vi.resetAllMocks()
  loadLyrics.mockResolvedValue(undefined)
  alternative.mockResolvedValue([])
  probe.mockResolvedValue(new Response())
})
afterEach(() => { vi.useRealTimers() })

function deferred<T>() {
  let done!: (value: T) => void
  const result = new Promise<T>(resolve => { done = resolve })
  return { result, done }
}

function fixture() {
  const s = empty()
  const track: Local = { id: 'one', source: 'NC', artist: 'A', album: '专辑', title: '样本', format: 'NC', duration: 120 }
  s.current = 'first'
  s.queue = [{ id: track.id, key: s.current }, { id: track.id, key: 'second' }]
  s.tracks[track.id] = track
  s.playing = true
  s.startedSession = s.session = 4
  s.prefs.autoUpgrade = false
  s.prefs.autoSwitch = false
  const send = vi.fn()
  const failure = vi.fn()
  const main = { isDestroyed: () => false, webContents: { send, isDestroyed: () => false } }
  const window = vi.fn(() => main)
  const source = createRenditions({
    lib: { s, data: s.tracks, later: vi.fn() },
    songLyrics: { manual: () => false },
    refresh: vi.fn(), broadcast: vi.fn(), mainWindow: window,
    video: { reportFor: () => vi.fn() }, cancelSkip: vi.fn(), playbackFailure: failure
  } as unknown as Parameters<typeof createRenditions>[0])
  const choice = { session: 4, token: 'choice', id: track.id, quality: 320000 as const }
  const find = () => source.picker.findSources(4, choice.token, true)
  const check = () => source.picker.inspect(4, choice.token, track.id)
  async function start() {
    await find()
    const result = source.switchSource(choice)
    await Promise.resolve()
    await Promise.resolve()
    const id = send.mock.lastCall?.[1].id as string
    expect(id).toMatch(/^handoff-/)
    return { id, result }
  }
  return { s, track, source, find, check, choice, start, send, failure, window, main }
}

it('同一菜单重复检测相同录音，只发布最后一次检测结果', async () => {
  const { source, find, choice, check, s } = fixture()
  await find()
  const old = deferred<SourceProbe>()
  inspect.mockReturnValueOnce(old.result).mockResolvedValueOnce({
    level: 320000, label: '320 kbps', verified: [{ level: 320000, tier: 320000, label: '320 kbps' }]
  })
  const previous = check()
  expect((await check())?.label).toBe('320 kbps')
  old.done({ level: 320000, label: '128 kbps', verified: [{ level: 320000, tier: 128000, label: '128 kbps' }] })
  expect(await previous).toBeUndefined()
  s.actualQuality = '320 kbps'
  expect(await source.switchSource(choice)).toBe('')
  expect(probe).not.toHaveBeenCalled()
})

it('取消后复用相同菜单标识和会话时，迟到检测无返回值', async () => {
  const { source, find, check, choice } = fixture()
  await find()
  const old = deferred<SourceProbe>()
  inspect.mockReturnValueOnce(old.result)
  const previous = check()
  source.picker.cancel(choice.token)
  await find()
  old.done({ level: 320000, label: '320 kbps', verified: [] })
  expect(await previous).toBeUndefined()
})

it.each(['queue', 'window', 'close'])('预热完成与实际接管之间归属变化，释放原备用轨 %s', async mode => {
  const { source, start, s, send, window, main } = fixture()
  const { id, result } = await start()
  source.picker.warmed(id, true)
  if (mode === 'queue') s.current = 'second'
  else if (mode === 'window') window.mockReturnValue({ ...main })
  else source.close()
  await result
  expect(s.handoff).toBeUndefined()
  expect(send).toHaveBeenLastCalledWith('warm-audio', { id, session: 4, cancel: true })
})

it('同会话切回同一录音也不能接受旧解码器迟到的报错和歌词', async () => {
  const { source, start, track, s, failure } = fixture()
  const old = deferred<{ lyric: string }>()
  loadLyrics.mockReturnValueOnce(old.result)
  const first = await start()
  source.picker.warmed(first.id, true)
  expect(await first.result).toBe('')
  const report = source.watch(first.id, track, '4')
  const second = await start()
  source.picker.warmed(second.id, true)
  expect(await second.result).toBe('')
  expect(s.handoff).toBe(second.id)
  old.done({ lyric: '旧歌词' })
  await old.result
  report(Error('late'))
  source.recoverAudio('新失败')
  expect(failure).toHaveBeenCalledWith('新失败')
  expect(display).not.toHaveBeenCalled()
})

it('预热通知发送失败后立即释放计时器', async () => {
  vi.useFakeTimers()
  const { source, find, send, choice } = fixture()
  await find()
  send.mockImplementationOnce(() => { throw Error('window closed') })
  await source.switchSource(choice)
  expect(vi.getTimerCount()).toBe(0)
})

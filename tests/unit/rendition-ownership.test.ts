import { deferred } from '../helpers/deferred'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { empty, type Local } from '../../src/shared/model'
import { songChannels } from '../../src/shared/sources'
import type { SourceProbe } from '../../src/shared/quality'
import { createRenditions } from '../../src/main/playback/renditions'
import { PlaybackHttpError } from '../../src/services/media/mediaResponse'

const { inspect, loadLyrics, display, probe, alternative } = vi.hoisted(() => ({
  inspect: vi.fn(), loadLyrics: vi.fn(), display: vi.fn(), probe: vi.fn(), alternative: vi.fn()
}))
vi.mock('../../src/main/work', () => ({ displayLyrics: display }))
vi.mock('../../src/main/library/library', () => ({ publicInfo: (track: Local) => track }))
vi.mock('../../src/main/playback/playbackStream', () => ({ playbackStream: probe }))
vi.mock('../../src/core/sourceQuality', () => ({ inspectSourceQuality: inspect }))
vi.mock('../../src/services/online', () => ({
  lyrics: loadLyrics, alternatives: alternative, alternativeBatches: alternative,
  qualityLabel: () => '320 kbps', deliveredSource: () => 'NC'
}))

beforeEach(() => {
  vi.resetAllMocks()
  loadLyrics.mockResolvedValue(undefined)
  alternative.mockResolvedValue([])
  probe.mockResolvedValue(new Response())
})
afterEach(() => { vi.useRealTimers() })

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
  const select = vi.fn()
  const later = vi.fn()
  const broadcast = vi.fn()
  const main = { isDestroyed: () => false, webContents: { send, isDestroyed: () => false } }
  const window = vi.fn(() => main)
  const source = createRenditions({
    lib: { s, data: s.tracks, later },
    songLyrics: { manual: () => false },
    refresh: vi.fn(), broadcast, mainWindow: window, select,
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
  return { s, track, source, find, check, choice, start, send, failure, window, main, select, later, broadcast }
}

const low = 'MP3 · ≈128 kbps'
const high = 'MP3 · ≈320 kbps'

it('关闭播放会话后，迟到的音质不能启动新升级、改写曲库或广播', async () => {
  const { s, track, source, later, broadcast } = fixture()
  s.prefs.autoUpgrade = true
  s.prefs.playQuality = 999000
  source.close()
  source.quality(track.id, track, low, undefined, undefined, '4')
  await Promise.resolve()
  expect(s.actualQuality).toBeUndefined()
  expect(track.lastQuality).toBeUndefined()
  expect(later).not.toHaveBeenCalled()
  expect(broadcast).not.toHaveBeenCalled()
  expect(alternative).not.toHaveBeenCalled()
})

it('关闭后不接受迟到的预备轨失败，也不再启动新菜单和预加载', async () => {
  const { s, track, source, broadcast } = fixture()
  s.next = track.id
  s.nextKey = 'second'
  s.autoMix = { session: 4, key: 'second', status: 'analyzing' }
  s.prefs.autoSwitch = true
  const failed = source.watch(track.id, track, 'next-4')
  source.close()
  source.close()
  failed(Error('late'))
  expect(s.autoMix.status).toBe('analyzing')
  expect(broadcast).not.toHaveBeenCalled()
  expect(source.prepareNext(track, 'next-4')).toBeUndefined()
  expect(await source.picker.findSources(4, 'late', false)).toEqual([])
  expect(alternative).not.toHaveBeenCalled()
})

it('失效菜单和不存在的候选不启动解码器，当前菜单仍能检测', async () => {
  const { source, find, choice, send, check } = fixture()
  await find()
  for (const invalid of [{ session: 3 }, { token: 'obsolete' }, { id: 'missing' }]) {
    expect(await source.switchSource({ ...choice, ...invalid })).toBeTruthy()
  }
  expect(send).not.toHaveBeenCalled()
  await check()
  expect(inspect).toHaveBeenCalledOnce()
  source.close()
})

it('同一录音原地交接后，只接收新解码器的音质和错误', async () => {
  const { s, track, source, start, later, failure } = fixture()
  const { id, result } = await start()
  source.quality(id, track, high, undefined, undefined, '4')
  source.picker.warmed(id, true)
  expect(await result).toBe('')
  expect(s.handoff).toBe(id)
  source.quality(track.id, track, low, undefined, undefined, '4')
  source.watch(track.id, track, '4')(Error('old'))
  expect(s.actualQuality).toBe(high)
  expect(later).not.toHaveBeenCalled()
  source.quality(id, track, low, undefined, undefined, '4')
  expect(s.actualQuality).toBe(low)
  expect(later).toHaveBeenCalledTimes(1)
  source.recoverAudio('当前解码器故障')
  expect(failure).toHaveBeenCalledWith('当前解码器故障')
  source.close()
})

function upgradeFixture(origin = 'KG', labels = [high]) {
  const context = fixture()
  const { s, track, source, send } = context
  track.source = origin
  const target = { ...track, id: 'two', source: origin === 'NC' ? 'KG' : 'NC' }
  s.prefs.autoUpgrade = true
  s.prefs.playQuality = 999000
  alternative.mockReturnValue([[target]])
  send.mockImplementation((_, { id, cancel }) => {
    if (cancel) return
    for (const label of labels) source.quality(id, target, label, undefined, undefined, '4')
    source.picker.warmed(id, true)
  })
  source.quality(track.id, track, low, undefined, undefined, '4')
  return { ...context, target }
}

it.each(songChannels)('%s 低于 SQ 时接管已验证的 HQ，拖动和暂停恢复后仍沿用同一录音', async origin => {
  const { s, source, target, track, select } = upgradeFixture(origin, ['MP3', high, 'MP3'])
  await vi.waitFor(() => expect(s.handoff).toBeDefined(), { interval: 5 })
  const id = s.handoff!
  expect(s.actualQuality).toBe(high)
  expect(s.actualSource).toBe(target.source)
  expect(source.get(id)).toBe(target)
  const request = source.prefs(id).playQuality
  source.beforeSeek()
  s.time = 76
  source.quality(id, target, 'MP3 · ≈319 kbps')
  source.interrupt()
  s.playing = false
  source.pause()
  s.playing = true
  source.checkPlaybackQuality()
  source.quality(id, target, 'MP3')
  source.quality(id, target, low, undefined, undefined, '3')
  source.quality(track.id, track, low)
  expect(s.actualQuality).toBe('MP3 · ≈319 kbps')
  expect(source.prefs(id).playQuality).toBe(request)
  expect(source.get(id)).toBe(target)
  expect(track.lastQuality).toBe(low)
  expect(alternative).toHaveBeenCalledTimes(1)
  expect(select).not.toHaveBeenCalled()
  source.close()
})

it('升级预热时连续拖动，只按最后的进度重试一次，旧预热不能接管', async () => {
  vi.useFakeTimers()
  const { s, source, target, send } = upgradeFixture()
  send.mockImplementationOnce(() => {})
  await vi.advanceTimersByTimeAsync(0)
  const old = send.mock.lastCall?.[1].id
  expect(old).toBeTruthy()
  const probes = probe.mock.calls.length
  // 同一录音在无损和三个增强档均只返回 HQ。拖动后不能再提交这些已完成的档位。
  expect(probe.mock.calls.map(([, , , prefs]) => prefs.playQuality)).toEqual([999000, 'hires', 'atmosphere', 'master'])
  for (const time of [60, 30, 93]) {
    source.beforeSeek()
    s.time = time
    await vi.advanceTimersByTimeAsync(180)
  }
  source.quality(old, target, high)
  source.picker.warmed(old, true)
  expect(s.handoff).toBeUndefined()
  expect(alternative).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(200)
  expect(s.handoff).toBeDefined()
  expect(s.handoff).not.toBe(old)
  expect(s.time).toBe(93)
  expect(s.actualQuality).toBe(high)
  expect(alternative).toHaveBeenCalledTimes(1)
  expect(probe).toHaveBeenCalledTimes(probes)
  expect(send.mock.calls.filter(([, message]) => !message.cancel)).toHaveLength(2)
  source.close()
})

it.each(['关闭', '切歌', '关闭升级'])('拖动后%s阻止迟到预热', async mode => {
  vi.useFakeTimers()
  const { s, source, send } = upgradeFixture()
  send.mockImplementationOnce(() => {})
  await vi.advanceTimersByTimeAsync(0)
  source.beforeSeek()
  if (mode === '关闭') source.close()
  if (mode === '切歌') s.current = 'second'
  if (mode === '关闭升级') {
    s.prefs.autoUpgrade = false
    source.settings(false, true, false, false)
  }
  await vi.advanceTimersByTimeAsync(500)
  expect(alternative).toHaveBeenCalledTimes(1)
  expect(s.handoff).toBeUndefined()
  expect(vi.getTimerCount()).toBe(0)
  source.close()
})

it.each(['降回原档', '解码失败'])('升级后若%s，按当前位置恢复原录音', async reason => {
  const { s, source, target, select, failure } = upgradeFixture()
  await vi.waitFor(() => expect(s.handoff).toBeDefined(), { interval: 5 })
  s.time = 43.5
  if (reason === '解码失败') source.recoverAudio('故障')
  else source.quality(s.handoff!, target, low)
  expect(select).toHaveBeenCalledExactlyOnceWith(s.current, true, 43.5)
  expect(failure).not.toHaveBeenCalled()
  source.close()
})

it.each(['临时中断', '服务端要求等待', '禁止重试', '拒绝访问'])(
  '高档中断后仍按原位置播放，只有可重试的网络中断允许再升级一次，%s', async mode => {
    const { s, source, track, target, select, send } = upgradeFixture()
    await vi.waitFor(() => expect(s.handoff).toBeDefined(), { interval: 5 })
    s.prefs.connectionRetries = mode === '禁止重试' ? 0 : 1
    s.time = 46
    select.mockImplementation(() => {
      source.clearPlaybackSource()
      s.startedSession = ++s.session
    })
    send.mockImplementation((_, { id, cancel }) => {
      if (!cancel) {
        source.quality(id, target, high, undefined, undefined, String(s.session))
        source.picker.warmed(id, true)
      }
    })
    const interrupt = () => {
      const report = source.watch(s.handoff!, target, String(s.session), null)
      report(new PlaybackHttpError(new Response(null, {
        status: mode === '拒绝访问' ? 403 : 503,
        headers: mode === '服务端要求等待' ? { 'retry-after': '60' } : {}
      })), false)
      source.recoverAudio('媒体中断')
      expect(select).toHaveBeenLastCalledWith(s.current, true, 46)
      source.quality(track.id, track, low, undefined, undefined, String(s.session))
    }
    interrupt()
    if (mode === '临时中断') {
      await vi.waitFor(() => expect(s.actualQuality).toBe(high), { interval: 5 })
      interrupt()
    }
    await Promise.resolve()
    expect(alternative).toHaveBeenCalledTimes(mode === '临时中断' ? 2 : 1)
    expect(s.actualQuality).toBe(low)
    source.close()
  }
)

it.each([low, high])('暂停时不打断播放，恢复后依据最后收到的 %s 复核音质', async label => {
  const { s, source, target, select } = upgradeFixture()
  await vi.waitFor(() => expect(s.handoff).toBeDefined(), { interval: 5 })
  source.interrupt()
  s.playing = false
  source.pause()
  s.time = 36.75
  source.quality(s.handoff!, target, low)
  source.quality(s.handoff!, target, label)
  expect(select).not.toHaveBeenCalled()
  s.playing = true
  source.checkPlaybackQuality()
  if (label === low) expect(select).toHaveBeenCalledExactlyOnceWith(s.current, true, 36.75)
  else {
    expect(select).not.toHaveBeenCalled()
    expect(source.get(s.handoff!)).toBe(target)
  }
  source.close()
})

it.each([low, 'MP3'])('探测为 HQ 但预热只收到 %s 时保留原录音', async label => {
  const { s, send, source, select } = upgradeFixture('KG', [label])
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2), { interval: 5 })
  expect(s.handoff).toBeUndefined()
  expect(s.actualQuality).toBe(low)
  expect(select).not.toHaveBeenCalled()
  source.close()
})

it('同一菜单重复检测相同录音，只发布最后一次检测结果', async () => {
  const { source, find, choice, check, s } = fixture()
  await find()
  const old = deferred<SourceProbe>()
  inspect.mockReturnValueOnce(old.promise).mockResolvedValueOnce({
    level: 320000, label: '320 kbps', verified: [{ level: 320000, tier: 320000, label: '320 kbps' }]
  })
  const previous = check()
  expect((await check())?.label).toBe('320 kbps')
  old.resolve({ level: 320000, label: '128 kbps', verified: [{ level: 320000, tier: 128000, label: '128 kbps' }] })
  expect(await previous).toBeUndefined()
  s.actualQuality = '320 kbps'
  expect(await source.switchSource(choice)).toBe('')
  expect(probe).not.toHaveBeenCalled()
})

it('取消后复用相同菜单标识和会话时，迟到检测无返回值', async () => {
  const { source, find, check, choice } = fixture()
  await find()
  const old = deferred<SourceProbe>()
  inspect.mockReturnValueOnce(old.promise)
  const previous = check()
  source.picker.cancel(choice.token)
  await find()
  old.resolve({ level: 320000, label: '320 kbps', verified: [] })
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
  loadLyrics.mockReturnValueOnce(old.promise)
  const first = await start()
  source.picker.warmed(first.id, true)
  expect(await first.result).toBe('')
  const report = source.watch(first.id, track, '4')
  const second = await start()
  source.picker.warmed(second.id, true)
  expect(await second.result).toBe('')
  expect(s.handoff).toBe(second.id)
  old.resolve({ lyric: '旧歌词' })
  await old.promise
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

it('预热就绪后同编号录音被替换，不允许旧解码器接管', async () => {
  const { source, start, s, send, track } = fixture()
  const { id, result } = await start()
  source.picker.warmed(id, true)
  s.tracks[track.id] = { ...track, title: '重扫后的录音' }
  await result
  expect(s.handoff).toBeUndefined()
  expect(send).toHaveBeenLastCalledWith('warm-audio', { id, session: 4, cancel: true })
  source.close()
})

it('打开菜单后同编号录音已替换，旧菜单不得探测或换源', async () => {
  const { source, find, check, choice, s, track, send } = fixture()
  await find()
  s.tracks[track.id] = { ...track, title: '新录音' }
  await check()
  expect(inspect).not.toHaveBeenCalled()
  expect(await source.switchSource(choice)).toBeTruthy()
  expect(send).not.toHaveBeenCalled()
  source.close()
})

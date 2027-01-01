import { expect, it, vi } from 'vitest'
import { ask } from '../../src/main/decision'
import { deferred } from '../helpers/deferred'
import type { BrowserWindow } from 'electron'
import { empty, type Local } from '../../src/shared/model'
import { freshTools } from '../../src/shared/playbackTools'
import { QueueEdits } from '../../src/core/queueEdits'
import { createProviderPlayback } from '../../src/main/playback/providerPlayback'
import { createPlaybackSession } from '../../src/main/playback/session'

vi.mock('../../src/main/playback/playbackStream', () => ({}))
vi.mock('../../src/main/library/library', () => ({ publicInfo: (t: Local) => t }))
vi.mock('../../src/main/work', () => ({}))
vi.mock('../../src/main/preferences/readingCommands', () => ({}))
vi.mock('../../src/main/decision', () => ({ ask: vi.fn() }))
type PlayerCallbacks = {
  finish: (failed: boolean) => void
  clock: (position: number, duration: number, running: boolean) => void
}
const players = vi.hoisted(() => [] as PlayerCallbacks[])
vi.mock('../../src/main/playback/mePlayer', () => ({
  MePlayer: class {
    constructor(
      readonly token: number,
      _id: string,
      _dir: string,
      callbacks: PlayerCallbacks
    ) {
      players.push(callbacks)
    }
    close = vi.fn()
    sync = vi.fn()
  }
}))
vi.mock('../../src/services/online', () => ({}))
vi.mock('../../src/services/media/hls', () => ({ releaseStreams: vi.fn() }))

function setup(plan = {}, command = vi.fn()) {
  const s = empty()
  const a = { id: 'a', title: '甲', duration: 40 } as Local
  const b = { ...a, id: 'b', title: '乙' }
  const data = { a, b }
  s.tracks = { a, b }
  s.queue = [
    { key: 'first', id: 'a' },
    { key: 'last', id: 'b' }
  ]
  s.current = 'first'
  s.nextKey = 'last'
  s.next = 'b'
  s.session = 5
  s.duration = 40
  s.playing = true
  s.prefs.mode = 102
  s.prefs.preload = true
  s.prefs.autoSwitch = true
  s.prefs.transition = 'normal'
  const begin = vi.fn()
  const sink = { stop: vi.fn(), holdExclusive: vi.fn(() => true) }
  const win = { isDestroyed: () => false, webContents: { isDestroyed: () => false, send: vi.fn() } }
  const playback = createPlaybackSession({
    lib: {
      s, data, historyBook: { begin, finish: vi.fn() }, readings: { get: vi.fn() },
      listening: { resetClock: vi.fn() }, later: vi.fn()
    },
    tools: {
      sleep: {
        plan, command,
        end: vi.fn(),
        select: (_key: string, play: boolean) => play,
        boundary: () => false
      },
      start: vi.fn(() => 0),
      beforeSeek: vi.fn()
    },
    styleDirector: { begin: vi.fn(), cancel: vi.fn() },
    songLyrics: { loadSongLyrics: vi.fn(), cancel: vi.fn() },
    sink,
    queueEdits: new QueueEdits(),
    sharedOutput: () => true,
    mainWindow: () => win,
    bring: vi.fn(),
    isExiting: () => false,
    refresh: vi.fn(),
    broadcast: vi.fn()
  } as unknown as Parameters<typeof createPlaybackSession>[0])
  return { s, data, playback, begin, sink, win: win as unknown as BrowserWindow }
}

it.each(['local', 'remote', 'paused', 'missing', 'opening', 'fallback', 'overlap', 'shared', 'busy'])(
  '手动切歌只为已就绪的本地独占输出保留端点，场景 %s', async scenario => {
    const { s, playback, data, win, sink } = setup()
    data.a.path = 'a.mp3'
    data.b.path = 'b.mp3'
    s.prefs.output = 'exclusive'
    s.startedSession = s.session
    s.outputInfo = 'WASAPI · 48000 Hz · S16LE'
    if (scenario === 'remote') data.b.remote = {}
    if (scenario === 'paused') s.playing = false
    if (scenario === 'missing') s.deviceMissing = true
    if (scenario === 'opening') s.outputInfo = ''
    if (scenario === 'fallback') s.outputFallback = true
    if (scenario === 'overlap') s.pcmSession = 4
    if (scenario === 'shared') s.prefs.output = 'browser'
    if (scenario === 'busy') sink.holdExclusive.mockReturnValue(false)
    await playback.handle({ type: 'next' }, win)
    expect(s.current).toBe('last')
    expect(s.session).toBe(6)
    expect(s.pcmSession).toBeUndefined()
    expect(s.outputInfo).toBe('')
    if (scenario === 'local' || scenario === 'busy') expect(sink.holdExclusive).toHaveBeenCalledWith(5, 6)
    else expect(sink.holdExclusive).not.toHaveBeenCalled()
    expect(sink.stop).toHaveBeenCalledTimes(scenario === 'local' ? 0 : 1)
  }
)

it.each([true, false])('上一首超过三秒先回开头，再按切歌，保留播放状态 %s', async playing => {
  const { s, playback, win } = setup()
  s.prefs.previousBehavior = 'restart'
  s.current = 'last'
  s.playing = playing
  s.time = 3.01
  await playback.handle({ type: 'previous' }, win)
  expect(s).toMatchObject({ current: 'last', time: 0, session: 5, playing })
  expect(win.webContents.send).toHaveBeenCalledWith('seek', { time: 0, session: 5 })
  await playback.handle({ type: 'previous' }, win)
  expect(s.current).toBe('first')
})

it.each(['default', 'threshold', 'loop', 'chapter', 'live', 'invalid'])('保留上一首原规则，场景 %s', async scenario => {
  const { s, playback, win } = setup()
  s.current = 'last'
  s.time = scenario === 'threshold' ? 3 : 10
  if (scenario !== 'default') s.prefs.previousBehavior = 'restart'
  if (scenario === 'loop' || scenario === 'chapter' || scenario === 'live') {
    s.tools = freshTools('last')
    if (scenario === 'loop') s.tools.a = 0
    if (scenario === 'chapter') s.tools.stopAt = 20
    if (scenario === 'live') s.tools.live = true
  }
  if (scenario === 'invalid') s.duration = Infinity
  await playback.handle({ type: 'previous' }, win)
  expect(s.current).toBe('first')
  expect(win.webContents.send).not.toHaveBeenCalled()
})

it('同编号替换预备录音时，旧请求不能将音质带入下一会话', () => {
  const { s, data, playback } = setup()
  playback.protocol.quality('b', data.b, '旧版本', undefined, undefined, 'next-5')
  data.b = { ...data.b }
  playback.report(5, 'ended', 'last', undefined)
  expect(s.current).toBe('last')
  expect(s.actualQuality).toBeUndefined()
})

it('同编号旧录音的迟到结果不覆盖有效预备音质', () => {
  const { s, data, playback } = setup()
  const old = data.b
  data.b = { ...data.b }
  playback.protocol.quality('b', data.b, '新版本', undefined, undefined, 'next-5')
  playback.protocol.quality('b', old, '旧版本', undefined, undefined, 'next-5')
  playback.report(5, 'ended', 'last', undefined)
  expect(s.current).toBe('last')
  expect(s.actualQuality).toBe('新版本')
})

it('探测视频期间相同队列键改指其他曲目，拒绝选择未经探测的曲目', async () => {
  const { s, playback, win } = setup()
  s.tracks.b.video = true
  const pending = playback.handle({ type: 'select', id: 'last' }, win)
  s.queue = [s.queue[0], { key: 'last', id: 'a' }]
  playback.video.complete(1, true)
  await pending
  expect(s.current).toBe('first')
  expect(s.session).toBe(5)
})

it('播放失败或会话关闭后，迟到的开始通知不能清错或写入历史', () => {
  const { s, playback, begin } = setup()
  s.playing = false
  s.error = '加载失败'
  playback.report(5, 'started', undefined, undefined)
  expect(s.error).toBe('加载失败')
  s.playing = true
  playback.close()
  playback.report(5, 'started', undefined, undefined)
  expect(begin).not.toHaveBeenCalled()
})

it('正常预备轨只在过渡窗口内接管，旧会话不能推进第二次', () => {
  const { s, playback } = setup()
  s.prefs.transition = 'crossfade'
  s.prefs.crossfadeSeconds = 4
  s.time = 1
  playback.report(5, 'advance', 'last', 3)
  expect(s.current).toBe('first')
  s.time = 39
  playback.report(5, 'advance', 'last', 3)
  expect(s.current).toBe('last')
  expect(s.session).toBe(6)
  expect(s.transitionFrom).toBe(5)
  expect(s.time).toBe(0)
  playback.report(5, 'ended', 'last', 0)
  expect(s.session).toBe(6)
  expect(s.playing).toBe(true)
})

it.each([1, 2, 3, 5])('失败后准确等待 %i 秒再切歌，途中改时长仅影响下一次失败', seconds => {
  vi.useFakeTimers()
  try {
    const { s, playback } = setup()
    s.prefs.skipFailed = true
    s.prefs.failedSkipSeconds = seconds
    playback.report(5, 'failed', '一次失败', undefined)
    s.prefs.failedSkipSeconds = seconds === 1 ? 5 : 1
    vi.advanceTimersByTime(seconds * 1000 - 1)
    expect(s.current).toBe('first')
    vi.advanceTimersByTime(1)
    expect(s.current).toBe('last')
  } finally {
    vi.useRealTimers()
  }
})

it('失败跳过等待期间同曲重开，旧定时器不会切走新会话', () => {
  vi.useFakeTimers()
  try {
    const { s, playback, begin } = setup()
    s.prefs.skipFailed = true
    playback.report(5, 'failed', '一次失败', undefined)
    expect(s.playing).toBe(false)
    playback.select('first')
    playback.report(6, 'started', undefined, undefined)
    vi.advanceTimersByTime(2100)
    expect(s.current).toBe('first')
    expect(begin).toHaveBeenCalledOnce()
    expect(s.error).toBe('')
  } finally {
    vi.useRealTimers()
  }
})

it('关闭插播视频恢复原队列，重复关闭不会重开一次', async () => {
  const { s, playback, win } = setup()
  s.tracks.b.video = true
  s.prefs.resumeVideo = true
  const pending = playback.handle({ type: 'select', id: 'last' }, win)
  playback.video.complete(1, true)
  await pending
  expect(s.current).toBe('last')
  await playback.handle({ type: 'closeVideo' }, win)
  expect(s.current).toBe('first')
  expect(s.playing).toBe(true)
  await playback.handle({ type: 'closeVideo' }, win)
  expect(s.session).toBe(7)
})

it('站点播放器只接受当前实例时钟，关闭后不能写回历史或重复推进队列', () => {
  const s = empty()
  s.playing = true
  const start = vi.fn(),
    fail = vi.fn(),
    advance = vi.fn()
  const provider = createProviderPlayback({
    s,
    dir: '',
    isExiting: () => false,
    open: () => ++s.session,
    refresh: vi.fn(),
    broadcast: vi.fn(),
    tick: () => false,
    playbackStarted: start,
    playbackFailure: fail,
    recordListening: vi.fn(),
    completedEpisode: vi.fn(),
    advance
  })
  const item: Local = {
    id: 'XM:22', title: '节目样本', artist: '', album: '', format: 'MP3',
    source: 'XM', remote: { id: '22' }, duration: 40
  }
  expect(provider.start(item)).toBe(true)
  const old = players.at(-1)!
  provider.start(item)
  const current = players.at(-1)!
  old.clock(12, 40, true)
  old.finish(true)
  expect(start).not.toHaveBeenCalled()
  current.clock(5, 40, true)
  current.clock(9, 40, true)
  expect(start).toHaveBeenCalledOnce()
  expect(s.time).toBe(9)
  current.finish(false)
  current.finish(true)
  current.clock(40, 40, true)
  expect(s.time).toBe(0)
  expect(advance).toHaveBeenCalledOnce()
  expect(fail).not.toHaveBeenCalled()
  expect(provider.active).toBe(false)
})

it.each(['close', 'replace', 'queue', 'denied', 'accepted'])('直播确认返回前复核选择与定时计划 %s', async action => {
  const command = vi.fn().mockReturnValue(action === 'denied' ? '定时已变更' : '')
  const { s, data, playback, win } = setup({ remainingTracks: 2, sleepId: 3 }, command)
  data.b.source = 'XM'
  data.b.resourceId = 'fm_42'
  const answer = deferred<'confirm'>()
  vi.mocked(ask).mockReturnValueOnce(answer.promise)
  const pending = playback.handle({ type: 'select', id: 'last' }, win)
  if (action === 'close') playback.close()
  if (action === 'replace') data.b = { ...data.b }
  if (action === 'queue') s.queue = [s.queue[0]]
  answer.resolve('confirm')
  await pending
  if (action === 'accepted') {
    expect(command).toHaveBeenCalledWith(expect.objectContaining({ action: 'sleep', value: 30 }))
    expect(s.current).toBe('last')
  } else {
    expect(command).toHaveBeenCalledTimes(action === 'denied' ? 1 : 0)
    expect(s.current).toBe('first')
    expect(s.session).toBe(5)
  }
})

it('在停止淡出途中手动切歌时释放旧端点，原计时器也不能停止新曲目', async () => {
  vi.useFakeTimers()
  try {
    const { s, data, playback, sink, win } = setup()
    data.a.path = 'a.mp3'
    data.b.path = 'b.mp3'
    s.prefs.output = 'exclusive'
    s.prefs.fadeStop = true
    s.prefs.stopFadeMs = 300
    s.outputInfo = 'WASAPI · 48000 Hz · S16LE'
    s.startedSession = s.session
    const pending = playback.handle({ type: 'stop' }, win)
    await vi.advanceTimersByTimeAsync(100)
    expect(s.stopping).toBe(true)
    await playback.handle({ type: 'next' }, win)
    await vi.advanceTimersByTimeAsync(300)
    await pending
    expect(s.current).toBe('last')
    expect(s.stopping).toBe(false)
    expect(sink.holdExclusive).not.toHaveBeenCalled()
    expect(sink.stop).toHaveBeenCalledOnce()
  } finally {
    vi.useRealTimers()
  }
})

it.each(['close', 'restart'])('已取消的停止淡出不会清空当前播放队列项 %s', async action => {
  vi.useFakeTimers()
  try {
    const { s, playback, win } = setup()
    s.prefs.fadeStop = true
    s.prefs.stopFadeMs = 300
    const pending = playback.handle({ type: 'stop' }, win)
    await vi.advanceTimersByTimeAsync(200)
    if (action === 'close') playback.close()
    else {
      s.stopping = false
      playback.interrupt()
    }
    const next = action === 'restart' ? playback.handle({ type: 'stop' }, win) : undefined
    await vi.advanceTimersByTimeAsync(120)
    await pending
    expect(s.current).toBe('first')
    if (next) {
      expect(s.stopping).toBe(true)
      await vi.advanceTimersByTimeAsync(200)
      await next
      expect(s.current).toBe('')
    }
  } finally {
    vi.useRealTimers()
  }
})

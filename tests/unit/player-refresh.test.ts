import { expect, it, vi } from 'vitest'
import { empty } from '../../src/shared/model'
import { QueueEdits } from '../../src/core/queueEdits'
import { createPlayerRefresh } from '../../src/main/lifecycle/playerRefresh'

function fixture() {
  const s = empty()
  s.tracks.one = { id: 'one', title: '测试', artist: '', album: '', source: 'QQ', format: 'QQ', duration: 60 }
  s.queue = [{ id: 'one', key: 'first' }, { id: 'one', key: 'second' }]
  s.current = 'first'
  const queueEdits = new QueueEdits()
  queueEdits.reset(s)
  const later = vi.fn()
  const resetClock = vi.fn()
  const syncNext = vi.fn()
  const syncAutoMix = vi.fn()
  const notify = vi.fn()
  const sync = vi.fn()
  let blocked = false
  let exiting = false
  let timelineReady: () => void = () => {}
  const player = createPlayerRefresh({
    lib: { s, queueSave: queueEdits.save, later, listening: { resetClock } },
    playback: { syncNext, recording: () => undefined, sync: vi.fn() },
    player: { sync, refreshDock: vi.fn() },
    sectionTimeline: { sync: (_state, _track, done) => { timelineReady = done } },
    queueEdits, recorder: { observe: vi.fn() },
    startup: { renderGpu: { sync: vi.fn() }, mediaStartup: { sync: vi.fn() } },
    isExiting: () => exiting, syncShortcuts: vi.fn(), syncEnvironment: vi.fn(),
    syncThrottling: vi.fn(), syncAutoMix, sleepBlocked: () => blocked, notify
  })
  return {
    player, s, syncNext, notify, syncAutoMix, resetClock, later, sync,
    exit: () => { exiting = true },
    block: () => { blocked = true },
    ready: () => timelineReady()
  }
}

it('重复录音按队列项预热，睡眠计时器阻止下一首时同步撤回预热和显示', () => {
  const f = fixture()
  f.player.run()
  expect(f.s.nextKey).toBe('second')
  expect(f.s.next).toBe('one')
  expect(f.syncNext).toHaveBeenLastCalledWith('second')
  f.block()
  f.player.run()
  expect(f.player.timerBlocksNext()).toBe(true)
  expect(f.s.nextKey).toBeUndefined()
  expect(f.s.next).toBeUndefined()
  expect(f.syncNext).toHaveBeenLastCalledWith(undefined)
  expect(f.resetClock).toHaveBeenCalledTimes(2)
  expect(f.later).toHaveBeenCalledTimes(2)
  expect(f.notify).toHaveBeenCalledTimes(2)
})

it('窗口同步期间退出，停止后续预热、混音、写入和迟到的章节广播', () => {
  const f = fixture()
  f.sync.mockImplementationOnce(f.exit)
  f.player.run()
  f.ready()
  f.player.run()
  expect(f.sync).toHaveBeenCalledOnce()
  expect(f.syncNext).not.toHaveBeenCalled()
  expect(f.syncAutoMix).not.toHaveBeenCalled()
  expect(f.notify).not.toHaveBeenCalled()
  expect(f.later).not.toHaveBeenCalled()
})

it('空队列仍会发布空状态，章节就绪只发布一次增量', () => {
  const f = fixture()
  f.s.current = ''
  f.s.queue = []
  f.player.run()
  expect(f.syncNext).toHaveBeenCalledWith(undefined)
  f.ready()
  expect(f.notify).toHaveBeenCalledTimes(2)
  expect(f.syncAutoMix).toHaveBeenCalledTimes(2)
  expect(f.later).toHaveBeenCalledOnce()
})

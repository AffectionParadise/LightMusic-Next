import { expect, it, vi } from 'vitest'
import { empty } from '../../src/shared/model'
import { islandSnapshot, type IslandClock, type IslandState } from '../../src/shared/island'
import type { VisitCredit } from '../../src/shared/trackCredits'
import { createIslandPlayback } from '../../src/main/windows/islandPlayback'

const clock: IslandClock = { session: -7, time: 3, duration: 70, levels: [] }
const target = { kind: 'artist', source: 'QQ', name: '歌手', term: '1' }

function fixture() {
  const s = empty()
  s.session = 7
  s.duration = 70
  s.playing = true
  const send = vi.fn(async () => '')
  const publish = vi.fn()
  const connections: ReturnType<typeof connect>[] = []
  function connect(_: unknown, changed: () => void, tick: (value: IslandClock) => void) {
    let visit: VisitCredit | undefined
    const connection = {
      changed, tick, unavailable: false, act: vi.fn(), select: vi.fn(),
      snapshot: (base: IslandState) => ({ ...base, session: clock.session }),
      accepts: (_action: unknown, token: unknown) => token === clock.session,
      visitArtist: (_slot: number, apply: VisitCredit) => { visit = apply },
      complete: () => visit?.(target),
      close: vi.fn(() => {
        changed()
        tick(clock)
      })
    }
    return connection
  }
  const playback = createIslandPlayback({ state: () => s, send, lookup: vi.fn() }, publish, (...args) => {
    const current = connect(...args)
    connections.push(current)
    return current
  })
  return { s, send, publish, connections, playback }
}

it('音乐岛滚轮复核最新开关、迷你步长和播放来源，拒绝外部会话接管音量', async () => {
  const { s, send, connections, playback } = fixture()
  s.prefs.volume = 0.5
  s.prefs.miniVolumeStep = 4
  s.prefs.islandWheelVolume = false
  s.prefs.islandFocusHideMs = 0
  s.prefs.tooltipDelay = 800
  expect(islandSnapshot(s).prefs).toMatchObject({ islandFocusHideMs: 0, tooltipDelay: 800 })
  expect(islandSnapshot(s).prefs.islandWheelVolume).toBe(false)
  await playback.act('louder')
  expect(send).not.toHaveBeenCalled()
  s.prefs.islandWheelVolume = true
  s.prefs.miniVolumeStep = 0
  expect(islandSnapshot(s).prefs.islandWheelVolume).toBe(false)
  await playback.act('quieter')
  expect(send).not.toHaveBeenCalled()
  s.prefs.miniVolumeStep = 4
  expect(islandSnapshot(s).prefs.islandWheelVolume).toBe(true)
  await playback.act('quieter')
  expect(send).toHaveBeenCalledWith({ type: 'settings', patch: { volume: 0.46, mute: false } })
  playback.act('source', 0)
  await playback.act('louder')
  expect(send).toHaveBeenCalledOnce()
  expect(connections[0].act).not.toHaveBeenCalled()
  playback.close()
})

it('音乐岛按本地会话校验时钟与跳转，不转发过期和越界请求', async () => {
  const { playback, send, publish, s } = fixture()
  expect(playback.accepts('seek', 7)).toBe(true)
  playback.broadcast('clock', { session: 6 })
  await playback.act('seek', -1)
  await playback.act('seek', 71)
  await playback.act('like')
  expect(publish).not.toHaveBeenCalled()
  expect(send).not.toHaveBeenCalled()
  await playback.act('seek', 70)
  expect(send).toHaveBeenCalledWith({ type: 'seek', session: s.session, time: 70 })
  playback.broadcast('clock', { session: 7, time: 20, duration: 70, bins: [0, 0, 255] })
  expect(publish).toHaveBeenCalledWith('island-clock', { session: 7, time: 20, duration: 70, levels: [1, 0, 0, 0, 0] })
  playback.broadcast('clock', { session: 7, time: 21, duration: 70, bins: [0, 0, 255], spectrumFrameId: 18 })
  expect(publish).toHaveBeenLastCalledWith('island-clock',
    { session: 7, time: 21, duration: 70, levels: [1, 0, 0, 0, 0], spectrumFrameId: 18 })
})

it('切回本地再用相同会话号重连时，旧连接的署名、时钟与状态全部失效', () => {
  const { playback, publish, connections, send } = fixture()
  const visit = vi.fn()
  playback.act('source', 0)
  const old = connections[0]
  playback.visitArtist(0, visit)
  playback.act('source', -1)
  expect(publish).toHaveBeenCalledTimes(2)
  expect(playback.accepts('seek', 7)).toBe(true)
  playback.act('source', 0)
  const next = connections[1]
  publish.mockClear()
  old.changed()
  old.tick(clock)
  old.complete()
  playback.broadcast('state', {})
  playback.broadcast('clock', { session: 7 })
  expect(publish).not.toHaveBeenCalled()
  expect(visit).not.toHaveBeenCalled()
  expect(playback.accepts('seek', 7)).toBe(false)
  expect(playback.accepts('seek', -7)).toBe(true)
  playback.act('seek', 3)
  expect(next.act).toHaveBeenCalledWith('seek', 3)
  expect(send).not.toHaveBeenCalled()
  next.tick(clock)
  expect(publish).toHaveBeenCalledWith('island-clock', clock)
  playback.visitArtist(0, visit)
  next.complete()
  expect(visit).toHaveBeenCalledWith(target)
  publish.mockClear()
  playback.close()
  playback.close()
  next.tick(clock)
  playback.broadcast('state', {})
  playback.act('source', 0)
  expect(connections).toHaveLength(2)
  expect(old.close).toHaveBeenCalledOnce()
  expect(next.close).toHaveBeenCalledOnce()
  expect(publish).not.toHaveBeenCalled()
  expect(playback.accepts('seek', -7)).toBe(false)
})

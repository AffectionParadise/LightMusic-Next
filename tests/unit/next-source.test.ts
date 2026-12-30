import { beforeEach, expect, it, vi } from 'vitest'
import { NextSource, type NextRendition } from '../../src/main/playback/nextSource'
import { createPreparedRendition } from '../../src/main/playback/preparedRendition'
import { audioLevels } from '../../src/shared/quality'
import { alternativeBatches } from '../../src/services/online'
import { defaults, type Local, type State } from '../../src/shared/model'

vi.mock('../../src/services/online', () => ({ alternativeBatches: vi.fn() }))
const song = {
  id: 'QQ-song', source: 'QQ', title: '水为媒', artist: '黄龄', album: '水为媒', duration: 263
} as Local
const copy = { ...song, id: 'NC-copy', source: 'NC', duration: 263.18 } as Local
const signal = new AbortController().signal
const failure = new Error('unavailable')
const denied = async () => { throw failure }

beforeEach(() => {
  vi.mocked(alternativeBatches).mockReset().mockImplementation(async function* () {
    yield [{ ...copy, artist: '礼越' }, { ...copy, duration: 258 }, copy]
  })
})

it('pins only the same recording, including the request level, across spare decoder seeks', async () => {
  const probe = vi.fn(async (_track: Local) => 'MP3 · ≈320 kbps')
  const deck = new NextSource(7, 'B', song, probe)
  const read = vi.fn(async ({ track }: NextRendition) => track === song ? denied() : new Response('audio'))
  const audio = await deck.open('bytes=0-', signal, 320000, read)
  expect(probe).toHaveBeenCalledTimes(1)
  expect(probe.mock.calls[0][0]).toBe(copy)
  expect(deck.selected).toEqual({ track: copy, request: 320000 })
  await deck.open('bytes=2048-', signal, 128000, read)
  expect(read).toHaveBeenLastCalledWith({ track: copy, request: 320000 }, signal)
  expect(alternativeBatches).toHaveBeenCalledTimes(1)
  deck.cancel()
  expect(await audio.text()).toBe('audio')
})

it('does not splice a new source into a failed range or replace a successful original', async () => {
  const deck = new NextSource(7, 'B', song, vi.fn())
  await expect(deck.open('bytes=1024-', signal, 320000, denied)).rejects.toBe(failure)
  await deck.open(null, signal, 320000, async () => new Response('original'))
  await expect(deck.open('bytes=0-', signal, 320000, denied)).rejects.toBe(failure)
  expect(deck.selected).toBeUndefined()
  expect(alternativeBatches).not.toHaveBeenCalled()
})

it.each(['首选失效', '首选降档', '次选也失效'])('备用轨在首段确认候选后才固定录音，%s', async mode => {
  const peer = { ...copy, id: 'KW-peer', source: 'KW' }
  vi.mocked(alternativeBatches).mockImplementation(async function* () { yield [copy, peer] })
  const probe = vi.fn(async (item: Local) => item === copy ? 'FLAC' : 'MP3 · ≈320 kbps')
  const deck = new NextSource(7, 'B', song, probe)
  const used: string[] = []
  const read = async ({ track }: NextRendition) => {
    used.push(track.id)
    if (track === song || (track === copy ? mode === '首选失效' : mode === '次选也失效')) return denied()
    const rate = track === copy ? 192 : 320
    return new Response(track.id, { headers: {
      'content-type': 'audio/mpeg', 'content-length': String(Math.round(rate * 125 * track.duration))
    } })
  }
  const audio = await deck.open(null, signal, 999000, read)
  const winner = mode === '次选也失效' ? copy : peer
  expect(await audio.text()).toBe(winner.id)
  expect(deck.selected?.track).toBe(winner)
  expect(used).toContain(peer.id)
  const seek = await deck.open('bytes=9000-', signal, 128000, read)
  expect(await seek.text()).toBe(winner.id)
  expect(alternativeBatches).toHaveBeenCalledOnce()
})

it.each([{ restricted: true }, { video: true }, { duration: 0 }, { album: '' }, { format: 'M3U8' }])(
  'does not search for an ineligible spare deck %j', async patch => {
    const deck = new NextSource(7, 'B', { ...song, ...patch }, vi.fn())
    await expect(deck.open(null, signal, 320000, denied)).rejects.toBe(failure)
    expect(alternativeBatches).not.toHaveBeenCalled()
  }
)

it('isolates the next occurrence and drops a late response after a queue or preference change', async () => {
  const state = { session: 7, nextKey: 'B', next: song.id, prefs: { ...defaults, transition: 'automix' } } as unknown as State
  const deck = new NextSource(7, 'B', song, async () => 'MP3 · ≈320 kbps')
  expect(deck.matches(state, song)).toBe(true)
  expect(deck.matches({ ...state, session: 8 }, song)).toBe(false)
  expect(deck.matches({ ...state, nextKey: 'other' }, song)).toBe(false)
  expect(deck.matches(state, { ...song })).toBe(false)
  state.prefs.autoSwitch = false
  expect(deck.matches(state, song)).toBe(false)
  const cancel = vi.fn()
  const pending = deck.open(null, signal, 320000, async ({ track }) => {
    if (track === song) throw failure
    deck.cancel()
    return new Response(new ReadableStream({ cancel }))
  })
  await expect(pending).rejects.toBe(failure)
  expect(cancel).toHaveBeenCalledOnce()
  expect(deck.selected).toBeUndefined()
})

function audio(rate: number, cancel = vi.fn()) {
  return new Response(new ReadableStream({ cancel }), {
    headers: { 'content-type': 'audio/mpeg', 'content-length': String(rate * 125 * song.duration) }
  })
}

it.each(audioLevels.flatMap(play => audioLevels.map(download => [play, download] as const)))(
  '切歌按播放偏好 %s 独立选档，下载偏好 %s 不影响接管和范围读取',
  async (playQuality, downloadQuality) => {
    const prefs = { ...defaults, autoUpgrade: true, autoSwitch: false, preload: true, preferLossless: false,
      playQuality, downloadQuality }
    const s = { session: 8, playing: true, next: song.id, nextKey: 'B', prefs } as State
    const adopt = vi.fn()
    const prepared = createPreparedRendition({
      s, lookup: () => song, recording: () => song, broadcast: vi.fn(), adopt,
      probeRecording: async () => 'MP3 · ≈320 kbps'
    })
    const deck = prepared.prepareNext(song, 'next-8')!
    const cancel = vi.fn()
    const read = vi.fn(async ({ track }: NextRendition) => track === song ? audio(128, cancel) : audio(320))
    const upgrade = playQuality !== 128000
    const winner = upgrade ? copy : song
    const label = upgrade ? 'MP3 · ≈320 kbps' : 'MP3 · ≈128 kbps'
    const [head, tail] = await Promise.all([
      deck.open('bytes=0-', signal, playQuality, read),
      deck.open('bytes=8192-', signal, playQuality, read)
    ])
    expect(read.mock.calls.map(([item]) => item.track.id)).toEqual([song.id, ...(upgrade ? [copy.id] : []), winner.id])
    expect(alternativeBatches).toHaveBeenCalledTimes(upgrade ? 1 : 0)
    expect(cancel).toHaveBeenCalledTimes(upgrade ? 1 : 0)
    prepared.quality(song.id, winner, label)
    prepared.quality(song.id, winner, 'MP3')
    const take = prepared.takeNext('B', song.id)
    prepared.cancel()
    s.session++
    take()
    expect(s.actualQuality).toBe(label)
    expect(adopt).toHaveBeenCalledTimes(upgrade ? 1 : 0)
    if (upgrade) expect(adopt.mock.calls[0][0].upgradeFrom).toBe('MP3 · ≈128 kbps')
    await head.body?.cancel()
    await tail.body?.cancel()
  }
)

it.each(['降档', '断线', '偏好关闭', '已达标'])('预载保留已经可播的原响应，%s', async mode => {
  const deck = new NextSource(7, 'B', song, async () => 'MP3 · ≈320 kbps',
    { ...defaults, autoSwitch: true, autoUpgrade: mode !== '偏好关闭' })
  const original = audio(mode === '已达标' ? 320 : 128)
  const cancel = vi.fn()
  const response = await deck.open(null, signal, 320000, async ({ track }) => {
    if (track === song) return original
    if (mode === '断线') throw failure
    return audio(128, cancel)
  })
  expect(response).toBe(original)
  expect(deck.selected).toBeUndefined()
  expect(alternativeBatches).toHaveBeenCalledTimes(['降档', '断线'].includes(mode) ? 1 : 0)
  if (mode === '降档') expect(cancel).toHaveBeenCalledOnce()
  await original.body?.cancel()
})

it('仅开启升级时不接管失败的原轨，连续换歌丢弃旧候选和旧缓存响应', async () => {
  const prefs = { ...defaults, autoSwitch: false, autoUpgrade: true }
  const deck = new NextSource(7, 'B', song, async () => 'MP3 · ≈320 kbps', prefs)
  await expect(deck.open(null, signal, 320000, denied)).rejects.toBe(failure)
  expect(alternativeBatches).not.toHaveBeenCalled()
  const cancel = vi.fn()
  await expect(deck.open(null, signal, 320000, async ({ track }) => {
    if (track === copy) deck.cancel()
    return audio(320, cancel)
  }, 'MP3 · ≈128 kbps')).rejects.toThrow()
  expect(cancel).toHaveBeenCalledTimes(2)
  expect(deck.selected).toBeUndefined()
})

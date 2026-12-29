import { expect, it, vi } from 'vitest'
import { createRenditionWarmup } from '../../src/main/playback/renditionWarmup'
import { empty, type Local } from '../../src/shared/model'

function fixture() {
  const state = empty()
  state.session = 7
  state.current = 'entry'
  state.playing = true
  state.prefs.autoUpgrade = true
  state.prefs.playQuality = 999000
  state.actualQuality = 'MP3 · ≈128 kbps'
  const send = vi.fn()
  const main = {
    isDestroyed: () => false,
    webContents: { isDestroyed: () => false, send }
  }
  const warmup = createRenditionWarmup(
    state,
    () => main as unknown as ReturnType<Parameters<typeof createRenditionWarmup>[1]>
  )
  const track = { id: 'replacement', title: '样本', artist: '歌手', album: '专辑', duration: 180, format: 'NC' } as Local
  return { state, warmup, track, send }
}

it('accepts a verified HQ when the SQ preference is unavailable', async () => {
  const { warmup, track, send } = fixture()
  const pending = warmup.warmTrack(track, new AbortController().signal, true, 999000)
  expect(pending).toBeDefined()
  const item = warmup.current!
  item.label = 'MP3 · ≈320 kbps'
  item.done(true)
  expect(await pending).toBe(item)
  expect(send).toHaveBeenCalledWith('warm-audio', { id: item.id, session: 7, duration: 180 })
  expect(item.take()).toBe(true)
  expect(warmup.current).toBeUndefined()
})

it('rejects a candidate that does not improve the currently playing LQ', async () => {
  const { warmup, track } = fixture()
  const pending = warmup.warmTrack(track, new AbortController().signal, true, 999000)
  const item = warmup.current!
  item.label = 'MP3 · ≈128 kbps'
  item.done(true)
  expect(await pending).toBeUndefined()
})

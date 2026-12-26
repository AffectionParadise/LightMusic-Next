import { afterEach, expect, it, vi } from 'vitest'
import { deviceRoute } from '../../src/renderer/src/audio/deviceRoute'
import { empty, type Bridge } from '../../src/shared/model'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function setup() {
  vi.useFakeTimers()
  const devices = Object.assign(new EventTarget(), { enumerateDevices: async () => [] })
  vi.stubGlobal('navigator', { mediaDevices: devices })
  vi.stubGlobal('window', globalThis)
  const outputEvent = vi.fn()
  const route = deviceRoute({
    outputEvent, endpoints: async () => [{ id: 'phones' }], deviceEffects: async () => true
  } as unknown as Bridge)
  const s = empty()
  s.prefs.output = 'exclusive'
  s.prefs.nativeDevice = 'phones'
  s.playing = true
  route.update(s)
  const failed = { ...s, outputInfo: '', outputFallback: true }
  return { route, s, failed, outputEvent, devices }
}

it('keeps a working fallback undisturbed until a device change or new playback request', async () => {
  const { route, failed, outputEvent, devices } = setup()
  route.update(failed)
  route.connected('')
  await vi.advanceTimersByTimeAsync(15000)
  expect(outputEvent).not.toHaveBeenCalled()
  for (let i = 0; i < 4; i++) devices.dispatchEvent(new Event('devicechange'))
  await vi.advanceTimersByTimeAsync(3000)
  expect(outputEvent).toHaveBeenCalledExactlyOnceWith('retry', 'exclusive:phones')
  route.update({ ...failed, playing: false })
  route.update(failed)
  expect(outputEvent).toHaveBeenCalledTimes(2)
  route.dispose()
})

it('retries an interrupted live stream once and ignores an obsolete retry after switching devices', async () => {
  const { route, s, failed, outputEvent } = setup()
  const live = { ...s, outputInfo: 'WASAPI · 48000 Hz · S16LE' }
  route.update(live)
  route.update(failed)
  await vi.advanceTimersByTimeAsync(1500)
  expect(outputEvent).toHaveBeenCalledExactlyOnceWith('retry', 'exclusive:phones')
  route.update(s)
  route.update(failed)
  await vi.advanceTimersByTimeAsync(8000)
  expect(outputEvent).toHaveBeenCalledTimes(1)
  route.update(live)
  route.update(failed)
  await vi.advanceTimersByTimeAsync(500)
  route.update({ ...s, prefs: { ...s.prefs, nativeDevice: '' } })
  await vi.advanceTimersByTimeAsync(8000)
  expect(outputEvent).toHaveBeenCalledTimes(1)
  route.dispose()
})

it('keeps a working fallback through repeat handoffs and retries on a real restart', async () => {
  const { route, failed, outputEvent } = setup()
  const play = { ...failed, session: 7, current: 'song', nextKey: 'song' }
  route.update(play)
  await vi.advanceTimersByTimeAsync(2000)
  for (const session of [8, 9, 10]) {
    route.update({ ...play, session, transitionFrom: session - 1, pcmSession: 7 })
    await vi.advanceTimersByTimeAsync(2000)
  }
  expect(outputEvent).not.toHaveBeenCalled()
  route.update({ ...play, session: 11 })
  expect(outputEvent).toHaveBeenCalledExactlyOnceWith('retry', 'exclusive:phones')
  route.dispose()
})

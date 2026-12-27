import { EventEmitter } from 'node:events'
import { afterEach, expect, test, vi } from 'vitest'
import { createConnection } from 'node:net'
import { Presence, presenceCover } from '../../src/main/integrations/presence'
import { empty } from '../../src/shared/model'
import { connectionDefaults, optionsWith, validConnectionAction } from '../../src/shared/connections'

vi.mock('node:net', async (original) => ({
  ...(await original<typeof import('node:net')>()),
  createConnection: vi.fn()
}))
afterEach(() => {
  vi.useRealTimers()
  vi.resetAllMocks()
})

test('connections stay opt-in and reject invalid settings as a single patch', () => {
  const options = { ...connectionDefaults }
  for (const key of ['stage', 'lyrics', 'obs', 'discord'] as const) expect(options[key]).toBe(false)
  for (const patch of [
    { obs: true, size: 145 },
    { obsPort: 1023 },
    { lyricsPort: 65536 },
    { delay: Infinity },
    { player: '../other' },
    { source: 'remote' },
    { color: 'url()' },
    { discord: true },
    { alignment: 'top' },
    { credentials: 'x' }
  ]) {
    expect(optionsWith(options, patch)).toBeUndefined()
  }
  expect(optionsWith(options, { stagePort: 65535, size: 144, delay: -5000 })).toMatchObject({
    size: 144,
    delay: -5000
  })
  expect(validConnectionAction({ type: 'copy', target: 'sync' })).toBe(false)
  expect(
    validConnectionAction({
      type: 'connect',
      target: 'navidrome',
      secret: 'x'.repeat(3000),
      address: 'https://invalid',
      remember: false
    })
  ).toBe(false)
  expect(validConnectionAction({ type: 'import', value: 'a'.repeat(256) })).toBe(false)
  expect(validConnectionAction({ type: 'configure', patch: null })).toBe(false)
})

test('Discord sends only chosen metadata to the desktop client and clears it on pause', () => {
  vi.useFakeTimers()
  const socket = Object.assign(new EventEmitter(), {
    write: vi.fn(),
    destroy: vi.fn(),
    setTimeout: vi.fn()
  })
  vi.mocked(createConnection).mockReturnValue(socket as unknown as import('node:net').Socket)
  const state = empty()
  state.queue = [{ id: 'track', key: 'queue-id' }]
  state.current = 'queue-id'
  state.tracks.track = {
    id: 'track',
    title: 'Track',
    artist: 'Artist',
    album: 'Hidden album',
    format: 'FLAC',
    duration: 90
  }
  state.playing = true
  const image = 'https://y.gtimg.cn/music/photo_new/T002R500x500M000abc.jpg'
  Object.assign(state.tracks.track,{source:'QQ',cover:'light://art/track'})
  const config = { ...connectionDefaults, appId: '123456789012345678', showTime: false }
  const rpc = new Presence(
    () => state,
    () => config,
    id => id === 'track' ? image : undefined
  )
  rpc.start()
  expect(createConnection).not.toHaveBeenCalled()
  config.discord = true
  rpc.start()
  socket.emit('connect')
  const packet = (n: number) => JSON.parse(socket.write.mock.calls[n][0].subarray(8).toString())
  expect(packet(0)).toEqual({ v: 1, client_id: config.appId })
  const ready = Buffer.from(JSON.stringify({ evt: 'READY' })),
    head = Buffer.alloc(8)
  head.writeUInt32LE(1)
  head.writeUInt32LE(ready.length, 4)
  socket.emit('data', head)
  expect(rpc.status).toBe('starting')
  socket.emit('data', ready)
  expect(rpc.status).toBe('active')
  expect(packet(1).args.activity).toEqual({ type: 2, details: 'Track', state: 'Artist' })
  state.playing = false
  vi.advanceTimersByTime(1500)
  expect(packet(2).args.activity).toBeNull()
  state.playing = true
  vi.advanceTimersByTime(1500)
  expect(packet(3).args.activity.details).toBe('Track')
  Object.assign(config, {sharePaused:true, shareCover:true, showTime:true})
  state.playing = false
  vi.advanceTimersByTime(1500)
  expect(packet(4).args.activity).toEqual({type:2, details:'Track',state:'Paused · Artist',assets:{large_image:image}})
  state.playing = true
  vi.advanceTimersByTime(1500)
  expect(packet(5).args.activity.timestamps.start).toBeTypeOf('number')
  state.privateSession = true
  vi.advanceTimersByTime(1500)
  expect(packet(6).args.activity).toBeNull()
  state.playing = false
  state.privateSession = false
  vi.advanceTimersByTime(1500)
  expect(socket.write).toHaveBeenCalledTimes(7)
  for (const url of [undefined,'file:///song.jpg','light://art/abc',image+'?key=x',image+'#id',image.replace('y.', 'user@y.'),'https://127.0.0.1/cover.jpg'])
    expect(presenceCover(url)).toBeUndefined()
  rpc.stop()
  expect(socket.destroy).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

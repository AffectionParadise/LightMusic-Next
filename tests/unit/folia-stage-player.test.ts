import { expect, it } from 'vitest'
import { WebSocket, type RawData } from 'ws'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { Broadcast } from '../../src/main/integrations/stream'
import { connectionDefaults, optionsWith } from '../../src/shared/connections'
import { empty } from '../../src/shared/model'

it('gates player data separately from stage input, redacts internal ids and follows seek, queue and repeat', async () => {
  const probe = createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const addr = probe.address()
  if (!addr || typeof addr === 'string') throw Error('listen')
  await new Promise<void>(done => probe.close(() => done()))
  const config = { ...connectionDefaults, stage: true, stagePort: addr.port }
  const s = empty()
  const t = { title: 'Local', artist: 'Example', album: 'file:///private', id: 'internal', duration: 80, format: 'WAV' }
  s.tracks[t.id] = t
  s.queue = Array.from({ length: 7 }, (_, i) => ({ id: t.id, key: 'private-key-' + i }))
  s.current = s.queue[4].key
  s.time = 2.25
  s.duration = 80
  s.playing = true
  const app = new Broadcast(() => s, () => config, () => 'fixture', () => {})
  const headers = { Authorization: 'Bearer fixture' }
  const base = 'http://127.0.0.1:' + addr.port + '/stage/player/'
  const request = (key: string, init: RequestInit = {}) => fetch(base + key, { headers, ...init })
  const open = () => new WebSocket(base.replace('http:', 'ws:') + 'ws', { headers })
  const message = async (socket: WebSocket) => {
    const [bytes] = await once(socket, 'message') as [RawData]
    return JSON.parse(bytes.toString())
  }
  app.start('stage')
  try {
    await expect.poll(() => app.status.stage).toBe('active')
    expect((await request('status')).status).toBe(403)
    expect(optionsWith(config, { stagePlayerRead: 1 })).toBeUndefined()
    config.stagePlayerRead = true
    expect((await request('status', { headers: {} })).status).toBe(401)
    expect((await request('status', { headers: { ...headers, origin: 'https://example.org' } })).status).toBe(403)
    expect((await request('queue?limit=1000')).status).toBe(400)
    expect((await request('control', { method: 'POST' })).status).toBe(405)
    const status = await (await request('status')).json()
    expect(status).toMatchObject({ playerState: 'PLAYING', current: { title: 'Local' },
      positionMs: 2250, queue: { currentIndex: 4, length: 7 } })
    expect(await (await request('time')).json()).toMatchObject({ positionMs: 2250, durationMs: 80000 })
    const q = await (await request('queue?limit=3&around=current')).json()
    expect(q.queue).toMatchObject({ offset: 3, nextOffset: 6 })
    expect(q.queue.items[0].id).toBe(q.queue.items[1].id)
    expect(q.queue.items[0].queueItemId).not.toBe(q.queue.items[1].queueItemId)
    expect(JSON.stringify(q)).not.toMatch(/internal|private|fixture/)
    const socket = open()
    expect(await message(socket)).toMatchObject({ event: 'STATUS', current: { title: 'Local' } })
    s.time = 27
    s.playing = false
    expect(await message(socket)).toMatchObject({ event: 'PLAYBACK_UPDATED', positionMs: 27000, playerState: 'PAUSED' })
    s.queue = s.queue.slice(0, 5)
    expect(await message(socket)).toMatchObject({ event: 'QUEUE_UPDATED', queue: { length: 5 } })
    s.current = s.queue[2].key
    s.session++
    expect(await message(socket)).toMatchObject({ event: 'TRACK_CHANGED', queue: { currentIndex: 2 } })
    const gone = once(socket, 'close')
    s.privateSession = true
    app.refresh()
    await gone
    expect((await request('queue')).status).toBe(403)
    s.privateSession = false
    const other = open()
    expect(await message(other)).toMatchObject({ event: 'STATUS', positionMs: 27000 })
    const closed = once(other, 'close')
    app.stop('stage')
    await closed
  } finally { app.stop('stage') }
})

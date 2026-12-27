import type { Server } from 'node:http'
import { randomUUID } from 'node:crypto'
import { WebSocketServer, type WebSocket } from 'ws'
import { privateMode } from '../../shared/playHistory'
import type { State, Track } from '../../shared/model'

const ms = (n: number) => Number.isFinite(n) ? Math.max(0, Math.round(n * 1000)) : 0
function label(value?: string) {
  if (!value || /[\\/]|\b(?:file:|data:|blob:|token=|cookie=|bearer )/i.test(value)) return ''
  return value.replace(/[\p{Cc}]/gu, ' ').slice(0, 256)
}
function bounds(params: URLSearchParams, length: number, current: number) {
  const limit = params.get('limit') ?? '50'
  const offset = params.get('offset') ?? '0'
  if (!/^\d{1,3}$/.test(limit) || !/^\d{1,9}$/.test(offset) || +limit < 1 || +limit > 100 ||
      (params.has('around') && params.get('around') !== 'current')) throw Error('badData')
  const start = params.has('around')
    ? Math.max(0, Math.min(length - +limit, current - Math.floor(+limit / 2))) : Math.min(+offset, length)
  return { offset: start, limit: +limit }
}

// Read-only API for the local player. It never forwards a stage sender's
// own lyrics back as the active song or exposes internal track/file IDs.
export class StagePlayer {
  private handles = new WeakMap<object, string>()
  private sockets = new Set<WebSocket>()
  private timer?: ReturnType<typeof setInterval>
  private server?: WebSocketServer
  private queue?: State['queue']
  private current = ''
  private index = -1
  private lastSession = -1
  private clock = ''
  constructor(private state: () => State, private enabled: () => boolean) {}

  available() {
    const s = this.state()
    return this.enabled() && !s.privateTrack && !privateMode(s)
  }
  private id(value: object) {
    const handle = this.handles.get(value) ?? randomUUID()
    this.handles.set(value, handle)
    return handle
  }
  private track(track?: Track) {
    return track ? {
      id: this.id(track), title: label(track.title), artist: label(track.artist), album: label(track.album),
      source: label(track.source) || 'local', durationMs: ms(track.duration), coverUrl: null
    } : null
  }
  snapshot(kind: string, params = new URLSearchParams()) {
    const s = this.state()
    if (this.queue !== s.queue || this.current !== s.current) {
      this.queue = s.queue
      this.current = s.current
      this.index = s.queue.findIndex(e => e.key === s.current)
    }
    const current = s.tracks[s.queue[this.index]?.id ?? '']
    const time = {
      domain: 'player-playback', direction: 'inside-out', playbackContext: 'normal-playback',
      playerState: !current ? 'IDLE' : s.playing && !s.deferred ? 'PLAYING' : 'PAUSED',
      positionMs: current ? ms(s.time) : 0, durationMs: current ? ms(s.duration) : 0, sampledAtMs: Date.now()
    }
    if (kind === 'time') return time
    const length = s.queue.length
    const summary = { currentIndex: this.index, length }
    const status = { ...time, current: this.track(current), queue: summary,
      controlCapabilities: {}, queueCapabilities: {} }
    if (kind !== 'queue') return status
    const { offset, limit } = bounds(params, length, this.index)
    const items = s.queue.slice(offset, offset + limit).map(e =>
      ({ queueItemId: this.id(e), ...this.track(s.tracks[e.id]) }))
    return { ...status, queue: { ...summary, items, offset, limit,
      nextOffset: offset + items.length < length ? offset + items.length : null } }
  }

  private lastQueue?: State['queue']
  private publish = () => {
    if (!this.available()) return this.disconnect()
    const s = this.state()
    const status = this.snapshot('status')
    const clock = [status.playerState, status.positionMs, status.durationMs].join(':')
    const event = this.lastSession !== s.session ? 'TRACK_CHANGED' :
      this.lastQueue !== s.queue ? 'QUEUE_UPDATED' : this.clock !== clock ? 'PLAYBACK_UPDATED' : ''
    this.lastSession = s.session
    this.lastQueue = s.queue
    this.clock = clock
    if (!event) return
    const data = JSON.stringify({ event, ...status })
    for (const peer of this.sockets) {
      if (peer.bufferedAmount > 262144) peer.terminate()
      else if (peer.readyState === peer.OPEN) peer.send(data)
    }
  }
  attach(server: Server, host: string, token: () => string) {
    const ws = this.server = new WebSocketServer({
      noServer: true, perMessageDeflate: false, maxPayload: 1024, clientTracking: false
    })
    server.on('upgrade', (req, socket, head) => {
      if (this.server !== ws || req.url !== '/stage/player/ws' || req.headers.host !== host ||
          (req.headers.origin && req.headers.origin !== 'http://' + host) ||
          req.headers.authorization !== 'Bearer ' + token() || !this.available() || this.sockets.size >= 8) {
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
        return
      }
      ws.handleUpgrade(req, socket, head, peer => {
        if (!this.sockets.size) this.publish()
        this.sockets.add(peer)
        peer.on('error', () => peer.terminate())
        peer.on('message', () => peer.close(1008, 'Read only'))
        peer.once('close', () => {
          this.sockets.delete(peer)
          if (!this.sockets.size) this.disconnect()
        })
        peer.send(JSON.stringify({ event: 'STATUS', ...this.snapshot('status') }))
        this.timer ??= setInterval(this.publish, 200)
      })
    })
  }
  disconnect() {
    clearInterval(this.timer)
    this.timer = undefined
    for (const peer of this.sockets) peer.terminate()
    this.sockets.clear()
    this.queue = this.lastQueue = undefined
  }
  stop() {
    this.disconnect()
    this.handles = new WeakMap()
    this.server?.close()
    this.server = undefined
  }
}

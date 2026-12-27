import { createConnection, type Socket } from 'node:net'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import type { ServiceState, ConnectionOptions } from '../../shared/connections'
import { active, type State } from '../../shared/model'
import { privateMode } from '../../shared/playHistory'

// Only public album CDN paths. Local files, private libraries, redirects
// and addresses with credentials or query data must stay local.
export function presenceCover(url?: string) {
  if (!url || url.length > 256) return
  if (/^https:\/\/y\.gtimg\.cn\/music\/photo_new\/T002R\d{2,4}x\d{2,4}M000[a-z0-9]+\.jpg$/i.test(url) ||
      /^https:\/\/p\d+\.music\.126\.net\/[a-z0-9_-]+={0,2}\/\d+\.(?:jpe?g|png)$/i.test(url))
    return url
}

// Discord desktop RPC. Use only the user's own application ID, never an account token.
export class Presence {
  status: ServiceState = 'off'
  private socket?: Socket
  private tick?: ReturnType<typeof setInterval>
  private timer?: ReturnType<typeof setTimeout>
  private sent = ''
  private last = 0
  private heard?: number
  constructor(
    private state: () => State,
    private options: () => ConnectionOptions,
    private cover?: (id: string) => string | undefined
  ) {}
  private write(op: number, data: unknown) {
    const bytes = Buffer.from(JSON.stringify(data)),
      head = Buffer.alloc(8)
    head.writeUInt32LE(op)
    head.writeUInt32LE(bytes.length, 4)
    this.socket?.write(Buffer.concat([head, bytes]))
  }
  private activity() {
    const s = this.state(),
      o = this.options(),
      t = active(s)
    const eligible = t && !s.deferred && !s.error && !s.stopping && !privateMode(s) && !s.privateTrack
    if (!eligible || this.heard !== s.session) this.heard = undefined
    const playing = eligible && s.playing
    if (playing) this.heard = s.session
    const paused = eligible && !playing && o.sharePaused && this.heard === s.session
    const sharing = t && (paused || playing)
    const image = sharing && o.shareCover && t.source && t.cover
      ? presenceCover(t.cover === 'light://art/' + t.id ? this.cover?.(t.id) : t.cover)
      : undefined
    const start = Math.round(Date.now() - (s.time * 1000) / s.prefs.speed)
    const stamp = playing && o.showTime ? Math.round(start / 5000) : 0
    const key = sharing ? JSON.stringify([s.session, t.title, t.artist, t.album, stamp, image, paused]) : 'idle'
    if (key === this.sent || (playing && Date.now() - this.last < 15000)) return
    this.last = playing ? Date.now() : 0
    this.sent = key
    const description = sharing
      ? [paused && 'Paused', o.shareArtist && t.artist, o.shareAlbum && t.album].filter(Boolean).join(' · ')
      : ''
    this.write(1, {
      cmd: 'SET_ACTIVITY',
      args: {
        pid: process.pid,
        activity: sharing
          ? {
              type: 2,
              details: (t.title || 'LightMusic').slice(0, 128),
              state: description.slice(0, 128) || undefined,
              timestamps: playing && o.showTime ? { start } : undefined,
              assets: image ? { large_image: image } : undefined
            }
          : null
      },
      nonce: randomUUID()
    })
  }
  stop() {
    clearInterval(this.tick)
    clearTimeout(this.timer)
    const socket = this.socket
    if (socket) {
      this.socket = undefined
      socket.destroy()
    }
    this.sent = ''
    this.heard = undefined
    this.last = 0
    this.status = 'off'
  }
  start() {
    this.stop()
    if (!this.options().discord) return
    this.status = 'starting'
    this.connect(0)
  }
  private connect(index: number) {
    const id = 'discord-ipc-' + index
    const path =
      process.platform === 'win32'
        ? '\\\\.\\pipe\\' + id
        : join(process.env.XDG_RUNTIME_DIR || tmpdir(), id)
    const socket = (this.socket = createConnection(path))
    let buffer = Buffer.alloc(0),
      ready = false
    socket.setTimeout(4500, () => socket.destroy())
    socket.on('connect', () => {
      if (socket === this.socket) this.write(0, { v: 1, client_id: this.options().appId })
    })
    socket.on('error', () => socket.destroy())
    socket.on('close', () => {
      if (socket !== this.socket) return
      this.socket = undefined
      clearInterval(this.tick)
      if (this.status === 'denied') return
      if (!ready && index < 9) {
        this.connect(index + 1)
        return
      }
      this.status = 'failed'
      this.timer = setTimeout(() => this.start(), 15000)
    })
    socket.on('data', (part) => {
      if (socket !== this.socket) return
      buffer = Buffer.concat([buffer, part])
      while (buffer.length >= 8) {
        const op = buffer.readUInt32LE(),
          size = buffer.readUInt32LE(4)
        if (size > 262144) {
          socket.destroy()
          return
        }
        if (buffer.length < 8 + size) return
        try {
          const data = JSON.parse(buffer.toString('utf8', 8, 8 + size))
          buffer = buffer.subarray(8 + size)
          if (op === 3) this.write(4, data)
          else if (op === 2 || data.evt === 'ERROR') {
            this.status = 'denied'
            socket.destroy()
            return
          } else if (!ready && data.evt === 'READY') {
            ready = true
            socket.setTimeout(0)
            this.status = 'active'
            this.activity()
            this.tick = setInterval(() => this.activity(), 1500)
          }
        } catch {
          socket.destroy()
          return
        }
      }
    })
  }
}

import { createHash } from 'node:crypto'
import { subsonicPath } from '../../services/library/homeCatalog'
import type { RemoteSong } from '../../shared/connections'
import type { Local } from '../../shared/model'

type Login = { address: string; username: string; secret: string }

// Only rows selected from this connection issue playback handles. The library
// can remember the title and the opaque handle, never the authenticated URL.
export class NavidromeAudio {
  private readonly handles = new Map<string, string>()
  private lifetime = new AbortController()
  song(handle: string) { return this.handles.get(handle) }

  reset() {
    this.lifetime.abort()
    this.lifetime = new AbortController()
    this.handles.clear()
  }

  select(login: Login, row: RemoteSong): Local {
    const id = 'nav-' + createHash('sha256')
      .update(JSON.stringify([login.address, login.username, row.id])).digest('hex')
    this.handles.delete(id)
    if (this.handles.size >= 256) this.handles.delete(this.handles.keys().next().value!)
    this.handles.set(id, row.id)
    return {
      id, title: row.title, artist: row.artist, album: row.album, duration: row.duration,
      format: 'Navidrome', noDownload: true, remote: { navidrome: true, streaming: true }
    }
  }

  async read(login: Login | undefined, id: string, request: Request) {
    const key = this.handles.get(id)
    if (!login || !key || request.method !== 'GET') return new Response(null, { status: 403 })
    const range = request.headers.get('range')
    if (range && !/^bytes=(?:\d{1,16}-\d{0,16}|-\d{1,16})$/.test(range))
      return new Response(null, { status: 416 })
    const controller = new AbortController()
    const signal = AbortSignal.any([this.lifetime.signal, controller.signal, request.signal])
    const timer = setTimeout(() => controller.abort(), 20000)
    try {
      const path = subsonicPath('stream', login.username, login.secret, { id: key })
      const response = await fetch(login.address + '/' + path, {
        signal, redirect: 'error', cache: 'no-store',
        headers: { 'Accept-Encoding': 'identity', ...(range ? { Range: range } : {}) }
      })
      const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() || ''
      const part = response.headers.get('content-range') || ''
      const bytes = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(part)
      const length = response.headers.get('content-length')
      const start = range && /^bytes=(\d+)-/.exec(range)
      const validRange = bytes && +bytes[2] >= +bytes[1] && +bytes[2] < +bytes[3] &&
        (!start || +start[1] === +bytes[1]) && (!length || +length === +bytes[2] - +bytes[1] + 1)
      if (!response.body || (response.status !== 200 && response.status !== 206) ||
          (response.status === 206 && (!range || !validRange)) ||
          !/^(?:audio\/[\w.+-]+|application\/(?:octet-stream|ogg))$/.test(type) ||
          response.headers.has('content-encoding') || length === '0') {
        await response.body?.cancel()
        return new Response(null, { status: [401, 403, 416].includes(response.status) ? response.status : 502 })
      }
      signal.throwIfAborted()
      const headers = new Headers({
        'Content-Type': type, 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*'
      })
      if (response.status === 206) headers.set('Content-Range', part)
      if (response.status === 206 || response.headers.get('accept-ranges') === 'bytes')
        headers.set('Accept-Ranges', 'bytes')
      if (length) headers.set('Content-Length', length)
      return new Response(response.body, { status: response.status, headers })
    } catch {
      return new Response(null, { status: signal.aborted ? 408 : 502 })
    } finally {
      clearTimeout(timer)
    }
  }
}

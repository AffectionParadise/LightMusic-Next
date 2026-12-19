import { createHash, randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, link, unlink, lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { HomeAudio, HomeView } from '../../shared/home'
import { remoteKeys } from '../../shared/home'

type Json = Record<string, unknown>
const text = (s: unknown) => (typeof s === 'string' ? s.slice(0, 240) : '')
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [])
const valid = (id: string) => /^(?:[a-f0-9]{32}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i.test(id)
const types = new Map(
  Object.entries({
    'audio/mp3': 'mp3',
    'audio/mpeg': 'mp3',
    'audio/aac': 'aac',
    'audio/flac': 'flac',
    'audio/x-flac': 'flac',
    'audio/ogg': 'ogg',
    'audio/opus': 'opus',
    'audio/mp4': 'm4a',
    'audio/x-wav': 'wav',
    'audio/wav': 'wav'
  })
)
async function* readStream(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      yield value
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
export class HomeServer {
  private base: URL
  private uid = ''
  private items: HomeAudio[] = []
  private sessions: HomeView['sessions'] = []
  constructor(
    address: string,
    private token: string
  ) {
    this.base = new URL(address)
    if (
      this.base.protocol !== 'https:' ||
      this.base.username ||
      this.base.password ||
      this.base.search ||
      this.base.hash ||
      !/^[-A-Za-z0-9._~]{8,512}$/.test(token)
    )
      throw Error('Invalid connection')
    if (!this.base.pathname.endsWith('/')) this.base.pathname += '/'
  }
  get host() {
    return this.base.host
  }
  private async request(path: string, signal: AbortSignal, method = 'GET') {
    const target = new URL(path, this.base)
    if (target.origin !== this.base.origin || !target.pathname.startsWith(this.base.pathname))
      throw Error('Invalid path')
    const reply = await fetch(target, {
      signal,
      method,
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      headers: {
        Authorization:
          'MediaBrowser Client="LightMusic", Device="Desktop", DeviceId="LightMusic-Local", Version="1", Token="' +
          this.token +
          '"'
      }
    })
    if (!reply.ok) {
      await reply.body?.cancel()
      throw Error('Server denied request')
    }
    return reply
  }
  private async json(path: string, signal: AbortSignal) {
    const res = await this.request(path, AbortSignal.any([signal, AbortSignal.timeout(15000)]))
    if (!res.body) throw Error()
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of readStream(res.body)) {
      if ((size += chunk.length) > 4 * 1024 * 1024) throw Error('Metadata limit')
      chunks.push(Buffer.from(chunk))
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  }
  async login(signal: AbortSignal) {
    const user = await this.json('Users/Me', signal)
    if (!valid(text(user?.Id))) throw Error('No user')
    this.uid = user.Id
  }
  async browse(query: string, page: number, signal: AbortSignal) {
    if (!this.uid) throw Error('Disconnected')
    const params = new URLSearchParams({
      userId: this.uid,
      recursive: 'true',
      includeItemTypes: 'Audio',
      sortBy: 'SortName',
      sortOrder: 'Ascending',
      limit: '40',
      startIndex: String(page * 40),
      searchTerm: query,
      enableImages: 'false'
    })
    const data = await this.json('Items?' + params, signal)
    if (!Array.isArray(data?.Items)) throw Error('Invalid page')
    const items = list(data.Items)
      .slice(0, 40)
      .filter((i) => valid(text(i.Id)) && i.Type === 'Audio')
      .map((i) => ({
        id: text(i.Id),
        title: text(i.Name),
        artist: Array.isArray(i.Artists) ? i.Artists.map(text).join(' / ').slice(0, 240) : '',
        album: text(i.Album),
        download: i.CanDownload !== false
      }))
    signal.throwIfAborted()
    // The same set backs the visible list and the download permission check.
    const previous = page ? this.items : []
    const merged = new Map(previous.map((item) => [item.id, item]))
    for (const item of items) merged.set(item.id, item)
    this.items = Array.from(merged.values())
    return {
      items: this.items,
      query,
      page,
      more: merged.size > previous.length && (page + 1) * 40 < Number(data.TotalRecordCount)
    }
  }
  async devices(signal: AbortSignal) {
    if (!this.uid) throw Error()
    const data = await this.json('Sessions?controllableByUserId=' + this.uid, signal)
    this.sessions = list(data)
      .filter((s) => s.UserId === this.uid && s.SupportsRemoteControl === true && valid(text(s.Id)))
      .slice(0, 20)
      .map((s) => ({
        device: text(s.DeviceName) || text(s.Client),
        id: text(s.Id),
        title: text((s.NowPlayingItem as Json)?.Name)
      }))
    return this.sessions
  }
  get latestSessions() {
    return this.sessions
  }
  async control(id: string, key: (typeof remoteKeys)[number], signal: AbortSignal) {
    if (!remoteKeys.includes(key) || !this.sessions.some((s) => s.id === id)) throw Error('Session missing')
    if (!(await this.devices(signal)).some((s) => s.id === id)) throw Error('Session changed')
    const res = await this.request(
      'Sessions/' + id + '/Playing/' + key,
      AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      'POST'
    )
    await res.body?.cancel()
  }
  async download(id: string, root: string, signal: AbortSignal) {
    const entry = this.items.find((i) => i.id === id && i.download)
    if (!entry) throw Error('Unavailable recording')
    const res = await this.request('Items/' + id + '/Download', signal)
    const path = await saveHomeAudio(res, [this.base.href, this.uid, id].join('\n'), root, signal)
    return { entry, path }
  }
}

export async function saveHomeAudio(res: Response, key: string, root: string, signal: AbortSignal) {
  const ext = types.get((res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase())
  const limit = 512 * 1024 * 1024
  const expected = Number(res.headers.get('content-length'))
  if (!ext || !res.body || res.status !== 200 || expected > limit) {
    await res.body?.cancel()
    throw Error('Unsupported response')
  }
  const dir = join(root, 'home-library')
  await mkdir(dir, { recursive: true })
  if (!(await lstat(dir)).isDirectory()) throw Error()
  const digest = createHash('sha256').update(key).digest('hex')
  const path = join(dir, digest + '.' + ext),
    tmp = path + '.' + randomUUID() + '.part'
  let bytes = 0
  try {
    await pipeline(
      readStream(res.body),
      async function* (stream) {
        for await (const chunk of stream) {
          if ((bytes += chunk.length) > limit) throw Error('File too large')
          yield chunk
        }
      },
      createWriteStream(tmp, { flags: 'wx', mode: 0o600 }),
      { signal }
    )
    if (!bytes || (expected && expected !== bytes)) throw Error('Incomplete')
    signal.throwIfAborted()
    await link(tmp, path).catch(async (err) => {
      if (err.code !== 'EEXIST') throw err
      const prev = await lstat(path)
      if (!prev.isFile() || prev.size !== bytes) throw Error('Existing file')
    })
  } finally {
    await unlink(tmp).catch(() => {})
  }
  return path
}

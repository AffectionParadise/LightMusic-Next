import { createHash, randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, link, unlink, lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { HomeAudio, HomeView, HomeProtocol } from '../../shared/home'
import {
  list,
  plexTracks,
  positive,
  sonicTracks,
  subsonicPath,
  text,
  webDavFiles,
  type DavFolder,
  type PageEntry
} from './homeCatalog'
import { container } from '../media/container'
import { remoteKeys, homeProtocols, needsUsername, supportsRemote } from '../../shared/home'

type Json = Record<string, unknown>
const valid = (id: string) => /^(?:[a-f0-9]{32}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i.test(id)
const types = new Map(
  Object.entries({
    'audio/mp3': 'mp3',
    'audio/mpeg': 'mp3',
    'audio/aac': 'aac',
    'audio/flac': 'flac',
    'audio/x-flac': 'flac',
    'audio/ogg': 'ogg',
    'audio/aiff': 'aiff',
    'audio/x-m4a': 'm4a',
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
  private canDownload = true
  private sonicVersion = '1.16.1'
  private sections: string[] = []
  private nextSection = { index: 0, offset: 0 }
  private folderStack: DavFolder[] = []
  private dav?: ReturnType<typeof webDavFiles>
  private paths = new Map<string, string>()
  constructor(
    address: string,
    private token: string,
    readonly protocol: HomeProtocol = 'jellyfin',
    private username = ''
  ) {
    this.base = new URL(address)
    if (
      !homeProtocols.includes(protocol) ||
      (protocol === 'emby' && (typeof username !== 'string' ||
        (!!username && !valid(username) && !positive(username)))) ||
      this.base.protocol !== 'https:' ||
      this.base.username ||
      this.base.password ||
      this.base.search ||
      this.base.hash ||
      typeof token !== 'string' ||
      !token ||
      token.length > 512 ||
      /[\x00-\x1f]/.test(token) ||
      (needsUsername(protocol)
        ? typeof username !== 'string' ||
          !username.trim() ||
          username.length > 128 ||
          /[\x00-\x1f]/.test(username) ||
          (protocol === 'webdav' && username.includes(':'))
        : !/^[-A-Za-z0-9._~]{8,512}$/.test(token))
    )
      throw Error('Invalid connection')
    if (!this.base.pathname.endsWith('/')) this.base.pathname += '/'
  }
  get host() {
    return this.base.host
  }
  private async request(path: string, signal: AbortSignal, method = 'GET') {
    const target = new URL(path, this.base)
    if (
      target.origin !== this.base.origin ||
      !target.pathname.startsWith(this.base.pathname) ||
      target.username ||
      target.password
    )
      throw Error('Invalid path')
    const headers: Record<string, string> = {}
    if (this.protocol === 'jellyfin') {
      headers.Authorization =
        'MediaBrowser Client="LightMusic", Device="Desktop", DeviceId="LightMusic-Local", Version="1", Token="' +
        this.token +
        '"'
    } else if (this.protocol === 'emby') {
      headers['X-Emby-Token'] = this.token
      headers['X-Emby-Authorization'] =
        'MediaBrowser Client="LightMusic", Device="Desktop", DeviceId="LightMusic-Local", Version="1"'
    } else if (this.protocol === 'plex') {
      headers['X-Plex-Token'] = this.token
      headers['X-Plex-Client-Identifier'] = 'LightMusic-Local'
      headers['X-Plex-Product'] = 'LightMusic'
      if (!path.startsWith('library/parts/')) headers.Accept = 'application/json'
    } else if (this.protocol === 'webdav') {
      headers.Authorization = 'Basic ' + Buffer.from(this.username + ':' + this.token).toString('base64')
      if (method === 'PROPFIND') {
        headers.Depth = '1'
        headers['Content-Type'] = 'application/xml; charset=utf-8'
      }
    }
    const reply = await fetch(target, {
      signal,
      method,
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      headers,
      body:
        method === 'PROPFIND' ? '<propfind xmlns="DAV:"><prop><resourcetype/></prop></propfind>' : undefined
    })
    if (!reply.ok) {
      await reply.body?.cancel()
      throw Error('Server denied request')
    }
    return reply
  }
  private async metadata(path: string, signal: AbortSignal, method = 'GET') {
    const res = await this.request(path, AbortSignal.any([signal, AbortSignal.timeout(15000)]), method)
    if (!res.body) throw Error()
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of readStream(res.body)) {
      if ((size += chunk.length) > 4 * 1024 * 1024) throw Error('Metadata limit')
      chunks.push(Buffer.from(chunk))
    }
    return Buffer.concat(chunks).toString('utf8')
  }
  private async json(path: string, signal: AbortSignal) {
    return JSON.parse(await this.metadata(path, signal))
  }
  private sonicPath(method: string, params: Record<string, string> = {}) {
    return subsonicPath(method, this.username, this.token, params, this.protocol === 'openSubsonic', this.sonicVersion)
  }
  private async sonic(method: string, signal: AbortSignal, params?: Record<string, string>): Promise<Json> {
    const data = (await this.json(this.sonicPath(method, params), signal))?.['subsonic-response']
    if (method === 'ping' && this.protocol === 'subsonic' && data?.status === 'failed' &&
        Number(data.error?.code) === 30 && this.sonicVersion === '1.16.1') {
      // Older servers can provide all required operations from the salted-auth version onward.
      this.sonicVersion = '1.13.0'
      return this.sonic(method, signal)
    }
    if (data?.status !== 'ok') throw Error('Server denied request')
    return data
  }
  async login(signal: AbortSignal) {
    if (this.protocol === 'webdav') {
      this.dav = await this.readFolder([], signal)
      this.uid = this.username
    } else if (this.protocol === 'plex') {
      const data = (await this.json('library/sections', signal))?.MediaContainer
      if (!Array.isArray(data?.Directory)) throw Error('No libraries')
      this.sections = list(data.Directory)
        .filter((item) => item.type === 'artist' && positive(item.key))
        .map((item) => String(item.key))
      if (!this.sections.length) throw Error('No music libraries')
      this.uid = 'plex'
    } else if (needsUsername(this.protocol)) {
      await this.sonic('ping', signal)
      this.uid = this.username
      this.canDownload = false
      try {
        const result = await this.sonic('getUser', signal, { username: this.username })
        const user = result.user as Json | undefined
        this.canDownload = user?.username === this.username && user?.downloadRole === true
      } catch {
        // Some servers do not implement getUser. Keep browsing available.
        signal.throwIfAborted()
      }
    } else {
      const embyId = this.protocol === 'emby' ? this.username : ''
      const user = await this.json('Users/' + (embyId || 'Me'), signal)
      if (embyId && String(user?.Id) !== embyId) throw Error('Wrong user')
      if (!valid(text(user?.Id)) && !(this.protocol === 'emby' && positive(user?.Id)))
        throw Error('No user')
      this.uid = String(user.Id)
      this.canDownload = user.Policy?.EnableContentDownloading !== false
    }
  }
  private async readFolder(stack: DavFolder[], signal: AbortSignal) {
    const path = stack.map((item) => item.path).join('')
    const xml = await this.metadata(path, signal, 'PROPFIND')
    return webDavFiles(xml, new URL(path, this.base))
  }
  async folder(id: string, signal: AbortSignal) {
    if (!this.dav || !this.uid || this.protocol !== 'webdav') throw Error('Disconnected')
    const entry = this.dav.folders.find((item) => item.id === id)
    if (id && !entry) throw Error('Stale folder')
    const stack = entry ? [...this.folderStack, entry] : this.folderStack.slice(0, -1)
    if (stack.length > 64) throw Error('Folder depth')
    const listing = await this.readFolder(stack, signal)
    signal.throwIfAborted()
    this.folderStack = stack
    this.dav = listing
    return this.browse('', 0, signal)
  }
  private async plexPage(query: string, page: number, signal: AbortSignal) {
    let { index, offset } = page ? this.nextSection : { index: 0, offset: 0 }
    // Advance through music sections independently. A short page may end one section.
    const rows: PageEntry[] = []
    while (rows.length < 40 && index < this.sections.length) {
      const size = 40 - rows.length
      const params = new URLSearchParams({
        type: '10',
        'X-Plex-Container-Start': String(offset),
        'X-Plex-Container-Size': String(size),
        ...(query ? { title: query } : {})
      })
      const data = (await this.json('library/sections/' + this.sections[index] + '/all?' + params, signal))
        ?.MediaContainer
      const raw = data?.Metadata ?? (data?.size === 0 ? [] : null)
      if (!Array.isArray(raw) || raw.length > size) throw Error('Invalid page')
      const chunk = plexTracks(raw)
      rows.push(...chunk)
      offset += raw.length
      if (!raw.length || (data.totalSize == null ? raw.length < size : offset >= Number(data.totalSize))) {
        index++
        offset = 0
      } else break
    }
    signal.throwIfAborted()
    this.nextSection = { index, offset }
    return { rows, more: index < this.sections.length }
  }
  private async page(
    query: string,
    page: number,
    signal: AbortSignal
  ): Promise<{ rows: PageEntry[]; more: boolean }> {
    const offset = page * 40
    if (this.protocol === 'plex') return this.plexPage(query, page, signal)
    if (this.dav) {
      const files = this.dav.tracks.filter((row) => row.title.toLowerCase().includes(query.toLowerCase()))
      const prefix = this.folderStack.map((item) => item.path).join('')
      return {
        rows: files.slice(offset, offset + 40).map((item) => ({ ...item, path: prefix + item.path })),
        more: files.length > offset + 40
      }
    }
    if (needsUsername(this.protocol)) {
      const data = await this.sonic('search3', signal, {
        query,
        songOffset: String(offset),
        songCount: '40',
        artistCount: '0',
        albumCount: '0'
      })
      if (!data.searchResult3 || typeof data.searchResult3 !== 'object') throw Error('Invalid page')
      const raw = (data.searchResult3 as Json).song ?? []
      if (!Array.isArray(raw)) throw Error('Invalid page')
      return { rows: sonicTracks(raw, this.canDownload).slice(0, 40), more: raw.length >= 40 }
    }
    const params = new URLSearchParams({
      userId: this.uid,
      recursive: 'true',
      includeItemTypes: 'Audio',
      sortBy: 'SortName',
      sortOrder: 'Ascending',
      limit: '40',
      startIndex: String(offset),
      searchTerm: query,
      enableImages: 'false'
    })
    const prefix = this.protocol === 'emby' ? 'Users/' + this.uid + '/' : ''
    const data = await this.json(prefix + 'Items?' + params, signal)
    if (!Array.isArray(data?.Items)) throw Error('Invalid page')
    const rows = list(data.Items)
      .slice(0, 40)
      .filter(
        (i) => (valid(text(i.Id)) || (this.protocol === 'emby' && positive(i.Id))) && i.Type === 'Audio'
      )
      .map((i) => ({
        id: String(i.Id),
        title: text(i.Name),
        artist: Array.isArray(i.Artists) ? i.Artists.map(text).join(' / ').slice(0, 240) : '',
        album: text(i.Album),
        download: this.canDownload && i.CanDownload !== false
      }))
    return { rows, more: offset + 40 < Number(data.TotalRecordCount) }
  }
  async browse(query: string, page: number, signal: AbortSignal) {
    if (!this.uid) throw Error('Disconnected')
    const { rows, more } = await this.page(query, page, signal)
    signal.throwIfAborted()
    const previous = page ? this.items : []
    const merged = new Map(previous.map((item) => [item.id, item]))
    if (!page) this.paths.clear()
    for (const { path, ...item } of rows) {
      if (path) this.paths.set(item.id, path)
      else this.paths.delete(item.id)
      merged.set(item.id, item)
    }
    this.items = Array.from(merged.values())
    return {
      items: this.items,
      query,
      page,
      more: merged.size > previous.length && more,
      ...(this.dav && {
        folder: this.folderStack.at(-1)?.name,
        folders: this.dav.folders.map(({ id, name }) => ({ id, name }))
      })
    }
  }
  async devices(signal: AbortSignal) {
    if (!this.uid || !supportsRemote(this.protocol)) throw Error()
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
    const route = supportsRemote(this.protocol)
      ? 'Items/' + id + '/Download'
      : this.protocol === 'plex' || this.protocol === 'webdav'
        ? this.paths.get(id)
        : this.sonicPath('download', { id })
    if (!route) throw Error('Unavailable recording')
    const res = await this.request(route, signal)
    const key =
      this.protocol === 'jellyfin'
        ? [this.base.href, this.uid, id]
        : [this.protocol, this.base.href, this.uid, this.dav ? route : id]
    const path = await saveHomeAudio(res, key.join('\n'), root, signal)
    return { entry, path }
  }
}

export async function saveHomeAudio(res: Response, key: string, root: string, signal: AbortSignal) {
  const mime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  let ext = types.get(mime)
  const limit = 512 * 1024 * 1024
  const expected = Number(res.headers.get('content-length'))
  if (
    (!ext && mime !== 'application/octet-stream') ||
    !res.body ||
    res.status !== 200 ||
    expected > limit
  ) {
    await res.body?.cancel()
    throw Error('Unsupported response')
  }
  const dir = join(root, 'home-library')
  await mkdir(dir, { recursive: true })
  if (!(await lstat(dir)).isDirectory()) throw Error()
  const digest = createHash('sha256').update(key).digest('hex')
  const tmp = join(dir, digest + '.' + randomUUID() + '.part')
  let head = Buffer.alloc(0)
  let bytes = 0
  try {
    await pipeline(
      readStream(res.body),
      async function* (stream) {
        for await (const chunk of stream) {
          if ((bytes += chunk.length) > limit) throw Error('File too large')
          if (!ext && head.length < 36) head = Buffer.concat([head, chunk.subarray(0, 36 - head.length)])
          yield chunk
        }
      },
      createWriteStream(tmp, { flags: 'wx', mode: 0o600 }),
      { signal }
    )
    if (!bytes || (expected && expected !== bytes)) throw Error('Incomplete')
    signal.throwIfAborted()
    ext ??= types.get(container(head, false))
    if (!ext) throw Error('Unsupported response')
    const path = join(dir, digest + '.' + ext)
    await link(tmp, path).catch(async (err) => {
      if (err.code !== 'EEXIST') throw err
      const prev = await lstat(path)
      if (!prev.isFile() || prev.size !== bytes) throw Error('Existing file')
    })
    return path
  } finally {
    await unlink(tmp).catch(() => {})
  }
}

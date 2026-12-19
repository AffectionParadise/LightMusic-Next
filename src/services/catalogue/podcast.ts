import { load } from 'cheerio'
import { createHash, randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { link, mkdir, unlink, lstat, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { IncomingMessage } from 'node:http'
import { publicGet, publicUrl } from '../integrations/lx'
import type { PodcastCommand, PodcastView } from '../../shared/podcast'
import { defaults, type Prefs } from '../../shared/model'
import { localTrackId } from '../../core/fileInfo'

const digest = (s: string) => createHash('sha256').update(s).digest('hex')
const mime: Record<string, string> = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/aac': 'aac',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/flac': 'flac',
  'audio/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/wav': 'wav',
  'video/mp4': 'mp4',
  'video/webm': 'webm'
}
export function podcastFailure(action: PodcastCommand['action'], error: unknown, en: boolean) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  if (error instanceof Error && error.name === 'AbortError') return ''
  const code = (error as NodeJS.ErrnoException | undefined)?.code
  if (code === 'EPROXY')
    return action === 'get'
      ? cn('代理未能连接单集音频服务器，请检查网络和代理设置', 'Could not reach the audio server through the proxy. Check your network and proxy settings.')
      : cn('无法通过在线代理连接订阅源，请检查代理设置后重试', 'Could not reach the feed through the proxy. Check proxy settings and retry.')
  if (action === 'get' && code === 'ETIMEDOUT')
    return cn(
      '连接单集音频服务器超时，请检查网络后重试',
      'Episode download timed out connecting to the audio server. Check your connection and retry.'
    )
  if (action === 'get' && ['ECONNRESET', 'EPIPE', 'ERR_STREAM_PREMATURE_CLOSE'].includes(code || ''))
    return cn(
      '单集下载中断，未保存不完整的音频，请重试',
      'Download interrupted. The incomplete episode was discarded. Please retry.'
    )
  if (code === 'ETIMEDOUT' || (error instanceof Error && error.name === 'TimeoutError')) {
    return action === 'get'
      ? cn('单集下载超时，请检查网络后重试', 'Episode download timed out. Check your connection and retry.')
      : cn('订阅源请求超时，请稍后重试', 'Feed request timed out. Try again later.')
  }
  if (code === 'ENOSPC') return cn('磁盘空间不足，请释放空间后重试', 'Free up disk space and try again.')
  if (action === 'get')
    return cn(
      '单集下载失败，请检查网络、音频可用性和磁盘空间',
      'Download failed. Check the connection, audio availability and disk space.'
    )
  if (action === 'remove' || action === 'cleanup')
    return cn(
      '无法保存播客设置，请检查磁盘空间和写入权限',
      'Check free space and write access for podcast settings.'
    )
  return cn(
    '无法载入播客，请检查公开 HTTPS 订阅地址和网络',
    'Check the public HTTPS feed URL and your connection.'
  )
}

export function subscription(raw: string) {
  const url = publicUrl(raw.trim())
  if (url.search || url.hash || url.href.length > 2000) throw Error('Only public feeds')
  return url.href
}
function episodeDuration(raw: string) {
  // RSS uses seconds, MM:SS or HH:MM:SS. Ignore bad metadata without dropping the audio.
  if (!/^(?:\d{1,7}|\d{1,3}:(?:[0-5]\d:)?[0-5]\d)$/.test(raw)) return
  const seconds = raw.split(':').reduce((total, part) => total * 60 + Number(part), 0)
  return seconds || undefined
}
function feedTitle(text: string, type: string | undefined, limit: number) {
  const value = text.trim()
  if (type?.toLowerCase() !== 'html') return value.slice(0, limit)
  // Atom HTML titles may contain encoded punctuation inside CDATA. Only return text.
  const fragment = load(value.slice(0, 4096), null, false)
  fragment('script,style,template').remove()
  fragment('br').replaceWith(' ')
  return fragment.root().text().replace(/\s+/g, ' ').trim().slice(0, limit)
}

const feedLimit = 4 * 1024 * 1024
const episodeLimit = 300
const itemSelector = 'channel > item,feed > entry'

function feedDocument(raw: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(raw) || raw.length > feedLimit) throw Error('Invalid feed')
  return load(raw, { xml: { withEndIndices: true } })
}

async function readFeed(res: IncomingMessage, base: string) {
  res.setEncoding('utf8')
  let raw = ''
  let candidates = 0
  let checked = false
  for await (const chunk of res) {
    const text = String(chunk)
    const left = feedLimit - raw.length
    raw += text.slice(0, left)
    // Tag counts only trigger a check. XML parsing distinguishes entries from CDATA and comments.
    if (!checked) candidates += text.match(/<\/(?:item|entry)>/g)?.length || 0
    if ((!checked && candidates >= episodeLimit) || text.length > left) {
      checked = true
      const $ = feedDocument(raw)
      const last = $(itemSelector)[episodeLimit - 1]
      // The XML parser gives an implicitly closed node an end index at EOF.
      if (last?.endIndex != null && last.endIndex < raw.length) return readEpisodes($, base)
      if (text.length > left) throw Error('Large feed')
    }
  }
  if (!res.complete) throw Error('Incomplete feed')
  return podcastFeed(raw, base)
}

export function podcastFeed(raw: string, base: string) {
  return readEpisodes(feedDocument(raw), base)
}

function readEpisodes($: ReturnType<typeof feedDocument>, base: string) {
  const heading = $('channel > title,feed > title').first()
  const title = feedTitle(heading.text(), heading.attr('type'), 150)
  const episodes = new Map<string, {
    id: string; title: string; url: string; ext: string; date: string; duration?: number
  }>()
  $(itemSelector)
    .slice(0, episodeLimit)
    .each((_, item) => {
      const el = $(item)
      const enclosure = el.children('enclosure,link[rel="enclosure"],media\\:content').first()
      const link = enclosure.attr('url') || enclosure.attr('href')
      if (!link || link.length > 8192) return
      try {
        const url = publicUrl(new URL(link, base).href)
        const type = enclosure.attr('type')?.split(';')[0].toLowerCase() || ''
        const ext =
          mime[type] ||
          url.pathname.match(/\.(mp3|m4a|aac|wav|flac|ogg|opus|mp4|webm)$/i)?.[1]?.toLowerCase()
        if (!ext) return
        const key = el.children('guid,id').first().text().trim() || url.origin + url.pathname
        const id = digest(base + '\n' + key)
        const date = el.children('pubDate,published,updated').first().text().trim().slice(0, 60)
        const label = el.children('title').first()
        const name = feedTitle(label.text(), label.attr('type'), 200)
        const duration = episodeDuration(el.children('itunes\\:duration').first().text().trim() || enclosure.attr('duration') || '')
        episodes.set(id, { id, title: name || date || title, url: url.href, ext, date, duration })
      } catch {
        /* an unsafe enclosure cannot invalidate the other episodes */
      }
    })
  if (!title || !episodes.size) throw Error('No episodes')
  return { title, episodes }
}
async function get(url: string, signal: AbortSignal, proxy: string) {
  for (let i = 0; i < 6; i++) {
    const res = await publicGet(url, signal, proxy)
    const code = res.statusCode || 0
    if (
      code === 200 &&
      (!res.headers['content-encoding'] || res.headers['content-encoding'] === 'identity')
    )
      return { res, url }
    res.destroy()
    if (code < 300 || code >= 400 || !res.headers.location) throw Error('Invalid response')
    url = new URL(res.headers.location, url).href
  }
  throw Error('Redirects')
}

type NetworkSettings = Pick<Prefs, 'mediaTimeout' | 'proxy'>
type AddEpisode = (
  path: string,
  title: string,
  artist: string,
  signal: AbortSignal,
  sha256?: string
) => Promise<void>

async function downloadEpisode(
  url: string,
  file: string,
  signal: AbortSignal,
  { mediaTimeout, proxy }: NetworkSettings,
  register: (sha256: string) => Promise<void>
) {
  const tmp = file + '.' + randomUUID() + '.part'
  const stalled = new AbortController()
  const transfer = AbortSignal.any([signal, stalled.signal])
  // Limit the wait for response headers separately from a long, active transfer.
  const deadline = setTimeout(() => {
    stalled.abort(Object.assign(new Error('Audio server timeout'), { code: 'ETIMEDOUT' }))
  }, 25000)
  let created = false
  try {
    const { res } = await get(url, transfer, proxy)
    clearTimeout(deadline)
    const idle = setTimeout(
      () => stalled.abort(new DOMException('Download stalled', 'TimeoutError')),
      mediaTimeout * 1000
    )
    const hash = createHash('sha256')
    try {
      const type = res.headers['content-type']?.split(';')[0].trim().toLowerCase() || ''
      const length = Number(res.headers['content-length'])
      const limit = 1024 ** 3
      if (!(mime[type] || type === 'application/octet-stream') || length > limit)
        throw Error('Invalid media')
      const writer = createWriteStream(tmp, { flags: 'wx' })
      writer.once('open', () => {
        created = true
      })
      let bytes = 0
      try {
        await pipeline(
          res,
          async function* (src) {
            for await (const chunk of src) {
              idle.refresh()
              bytes += chunk.length
              if (bytes > limit) throw Error('Size limit')
              hash.update(chunk)
              yield chunk
            }
          },
          writer,
          { signal: transfer }
        )
      } finally {
        // Windows may still be opening the file when the first chunk fails.
        if (!writer.closed) await new Promise<void>((resolve) => writer.once('close', resolve))
      }
      if (!res.complete || !bytes || (Number.isFinite(length) && bytes !== length))
        throw Object.assign(new Error('Incomplete media'), { code: 'ERR_STREAM_PREMATURE_CLOSE' })
    } finally {
      clearTimeout(idle)
      res.destroy()
    }
    transfer.throwIfAborted()
    const original = await lstat(tmp, { bigint: true })
    await link(tmp, file)
    try {
      signal.throwIfAborted()
      await register(hash.digest('hex'))
    } catch (error) {
      // Keep the temporary hard link until scanning succeeds. Never remove a replacement file.
      const current = await lstat(file, { bigint: true }).catch(() => undefined)
      if (
        current?.isFile() &&
        current.dev === original.dev &&
        current.ino === original.ino &&
        current.size === original.size &&
        current.mtimeNs === original.mtimeNs
      )
        await unlink(file)
      throw error
    }
  } catch (error) {
    transfer.throwIfAborted()
    throw error
  } finally {
    clearTimeout(deadline)
    if (created) await unlink(tmp).catch(() => {})
  }
}

export class Podcasts {
  private feeds = new Map<string, { url: string; title: string }>()
  private active?: ReturnType<typeof podcastFeed>
  private selected = ''
  private task?: AbortController
  private file: string
  cleanup=false
  private downloading?: string
  private failed?: string
  constructor(private root: string, private network: () => NetworkSettings = () => defaults) {
    this.file = join(root, 'subscriptions.json')
  }
  async init() {
    this.cleanup=await readFile(join(this.root,'podcast-retention'),'utf8').then(s=>s==='7d-trash').catch(()=>false)
    try {
      const data = JSON.parse(await readFile(this.file, 'utf8'))
      for (const f of data.slice(0, 100)) {
        const url = subscription(f.url)
        this.feeds.set(digest(url), { url, title: String(f.title).slice(0, 150) })
      }
    } catch {
      /* first start or corrupt configuration */
    }
  }
  private episodePath(id: string, ext: string) {
    return join(this.root, 'podcasts', id + '.' + ext)
  }
  view(): PodcastView {
    return {
      cleanup:this.cleanup,
      busy: !!this.task,
      downloading: this.downloading,
      failed: this.failed,
      selected: this.selected,
      feeds: Array.from(this.feeds, ([id, f]) => ({ id, title: f.title })),
      episodes: Array.from(this.active?.episodes.values() || [], ({ id, title, date, duration, ext }) => ({
        id,
        title,
        date,
        duration,
        localId: localTrackId(this.episodePath(id, ext)),
        format: ext.toUpperCase()
      }))
    }
  }
  private async save(data: typeof this.feeds) {
    const path = this.file + '.tmp'
    await writeFile(path, JSON.stringify(Array.from(data.values())), { mode: 0o600 })
    await rename(path, this.file)
    this.feeds = data
  }
  cancel() {
    this.task?.abort()
  }
  async run(
    action: string,
    id: string,
    render: () => void,
    add: AddEpisode
  ) {
    if (action === 'cancel') {
      this.cancel()
      return
    }
    if (this.task) return
    this.task = new AbortController()
    if (action === 'get') {
      this.downloading = id
      this.failed = undefined
    }
    const signal = AbortSignal.any([
      this.task.signal,
      AbortSignal.timeout(action === 'get' ? 1200000 : 25000)
    ])
    render()
    try {
      if(action==='cleanup'){
        const enabled=id==='yes'
        await writeFile(join(this.root,'podcast-retention'),enabled?'7d-trash':'off',{mode:0o600})
        this.cleanup=enabled
      }else if (action === 'remove') {
        const feeds = new Map(this.feeds)
        feeds.delete(id)
        await this.save(feeds)
        if (id === this.selected) {
          this.active = undefined
          this.selected = ''
        }
      } else if (action === 'get') {
        const item = this.active?.episodes.get(id)
        if (!item || !this.active) return
        const dir = join(this.root, 'podcasts')
        await mkdir(dir, { recursive: true })
        if (!(await lstat(dir)).isDirectory()) throw Error('Invalid destination')
        const file = this.episodePath(item.id, item.ext)
        const existing = await lstat(file).catch(() => undefined)
        if (existing && !existing.isFile()) throw Error('Invalid destination')
        const artist = this.active.title
        const register = (sha256?: string) => add(file, item.title, artist, signal, sha256)
        signal.throwIfAborted()
        if (existing) await register()
        else await downloadEpisode(item.url, file, signal, this.network(), register)
      } else {
        const url = action === 'add' ? subscription(id) : this.feeds.get(id)?.url
        if (!url || (!this.feeds.has(digest(url)) && this.feeds.size >= 100)) throw Error('Invalid feed')
        const { res, url: base } = await get(url, signal, this.network().proxy)
        const data = await readFeed(res, base)
        signal.throwIfAborted()
        const key = digest(url)
        await this.save(new Map(this.feeds).set(key, { title: data.title, url }))
        this.selected = key
        this.active = data
      }
    } catch (error) {
      // Node wraps both a manual cancel and a request deadline in an AbortError.
      if (action === 'get' && !this.task.signal.aborted) this.failed = id
      if (signal.aborted) throw signal.reason
      if (action === 'get' && error instanceof Error && error.name === 'AbortError')
        throw Object.assign(new Error('Interrupted'), { code: 'ERR_STREAM_PREMATURE_CLOSE' })
      throw error
    } finally {
      this.downloading = undefined
      this.task = undefined
      render()
    }
  }
}

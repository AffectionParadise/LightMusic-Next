import { load } from 'cheerio'
import { createHash, randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { link, mkdir, unlink, lstat, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { publicGet, publicUrl } from '../integrations/lx'
import type { PodcastView } from '../../shared/podcast'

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
export function subscription(raw: string) {
  const url = publicUrl(raw.trim())
  if (url.search || url.hash || url.href.length > 2000) throw Error('Only public feeds')
  return url.href
}
export function podcastFeed(raw: string, base: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(raw) || raw.length > 4 * 1024 * 1024) throw Error('Invalid feed')
  const $ = load(raw, { xml: true })
  const title = $('channel > title,feed > title').first().text().trim().slice(0, 150)
  const episodes = new Map<string, { id: string; title: string; url: string; ext: string; date: string }>()
  $('channel > item,feed > entry')
    .slice(0, 300)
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
        const name = el.children('title').first().text().trim().slice(0, 200)
        episodes.set(id, { id, title: name || date || title, url: url.href, ext, date })
      } catch {
        /* an unsafe enclosure cannot invalidate the other episodes */
      }
    })
  if (!title || !episodes.size) throw Error('No episodes')
  return { title, episodes }
}
async function get(url: string, signal: AbortSignal) {
  for (let i = 0; i < 6; i++) {
    const res = await publicGet(url, signal)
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
export class Podcasts {
  private feeds = new Map<string, { url: string; title: string }>()
  private active?: ReturnType<typeof podcastFeed>
  private selected = ''
  private task?: AbortController
  private file: string
  cleanup=false
  private receipt?:{path:string;sha256:string}
  created(path:string){return this.receipt?.path===path?this.receipt.sha256:undefined}
  constructor(private root: string) {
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
  view(): PodcastView {
    return {
      cleanup:this.cleanup,
      busy: !!this.task,
      selected: this.selected,
      feeds: Array.from(this.feeds, ([id, f]) => ({ id, title: f.title })),
      episodes: Array.from(this.active?.episodes.values() || [], ({ id, title, date }) => ({
        id,
        title,
        date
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
    add: (path: string, title: string, artist: string) => Promise<void>
  ) {
    if (action === 'cancel') {
      this.cancel()
      return
    }
    if (this.task) return
    this.task = new AbortController()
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
        const file = join(dir, item.id + '.' + item.ext)
        const existing = await lstat(file).catch(() => undefined)
        if (existing && !existing.isFile()) throw Error('Invalid destination')
        if (!existing) {
          const tmp = file + '.' + randomUUID() + '.part'
          const { res } = await get(item.url, signal)
          try {
            const type = res.headers['content-type']?.split(';')[0] || ''
            const length = Number(res.headers['content-length'])
            const limit = 1024 ** 3
            if (!(mime[type] || type === 'application/octet-stream') || length > limit)
              throw Error('Invalid media')
            const hash=createHash('sha256')
            let bytes = 0
            await pipeline(
              res,
              async function* (src) {
                for await (const chunk of src) {
                  hash.update(chunk)
                  bytes += chunk.length
                  if (bytes > limit) throw Error('Size limit')
                  yield chunk
                }
              },
              createWriteStream(tmp, { flags: 'wx' }),
              { signal }
            )
            if (!res.complete || !bytes || (Number.isFinite(length) && bytes !== length))
              throw Error('Incomplete media')
            signal.throwIfAborted()
            await link(tmp, file)
            this.receipt={path:file,sha256:hash.digest('hex')}
          } finally {
            res.destroy()
            await unlink(tmp).catch(() => {})
          }
        }
        signal.throwIfAborted()
        await add(file, item.title, this.active.title)
      } else {
        const url = action === 'add' ? subscription(id) : this.feeds.get(id)?.url
        if (!url || (!this.feeds.has(digest(url)) && this.feeds.size >= 100)) throw Error('Invalid feed')
        const { res, url: base } = await get(url, signal)
        let raw = '',
          size = 0
        res.setEncoding('utf8')
        for await (const chunk of res) {
          size += chunk.length
          if (size > 4 * 1024 * 1024) throw Error('Large feed')
          raw += chunk
        }
        const data = podcastFeed(raw, base)
        signal.throwIfAborted()
        const key = digest(url)
        await this.save(new Map(this.feeds).set(key, { title: data.title, url }))
        this.selected = key
        this.active = data
      }
    } finally {
      this.receipt=undefined
      this.task = undefined
      render()
    }
  }
}

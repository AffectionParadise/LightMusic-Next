import { randomUUID } from 'node:crypto'
import { obj, responseBytes } from '../media/remote'
import { decodeLyrics } from './decodeLyrics'

const text = (list: unknown) => Array.isArray(list)
  ? list.slice(0, 8).filter(v => typeof v === 'string').join(' / ').trim().replace(/\s+/g, ' ').slice(0, 256)
  : ''
const ids = (list: unknown) => Array.isArray(list)
  ? list.slice(0, 64).filter(item => typeof item === 'string' && /^[a-z0-9]{1,48}$/i.test(item))
  : []
type Candidate = {
  id: number
  identity: string
  title: string
  artist: string
  album: string
  exact: boolean
}

async function request(query: Record<string,string>, signal: AbortSignal, search = false) {
  signal.throwIfAborted()
  const path = search ? 'search' : 'get'
  const response = await fetch('https://api.amll.dev/v1/lyrics/' + path + '?' + new URLSearchParams(query), {
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    redirect: 'error', credentials: 'omit', headers: {
      Accept: 'application/json', 'User-Agent': 'LightMusic (AffectionParadise/LightMusic-Next)'
    }
  })
  if (response.status === 404) {
    await response.body?.cancel()
    return
  }
  const body = obj(JSON.parse((await responseBytes(response, search ? 1000000 : 4000000)).toString('utf8')))
  if (body.status !== 200 || !body.data) throw Error('Invalid AMLL response')
  return obj(body.data)
}

function candidate(row: Record<string,unknown>, identity?: string): Candidate {
  const title = text(row.musicNames)
  if (typeof row.id !== 'number' || !Number.isSafeInteger(row.id) || row.id <= 0 || !title)
    throw Error('Invalid AMLL entry')
  const keys = [...ids(row.qqMusicIds).map(id => 'QQ:' + id), ...ids(row.ncmMusicIds).map(id => 'NC:' + id)]
  if (identity && !keys.includes(identity)) throw Error('Wrong platform or ID')
  return {
    id: row.id, title, identity: identity ?? keys[0] ?? 'AMLL:' + row.id,
    artist: text(row.artistNames), album: text(row.albumNames), exact: !!identity
  }
}

// Explicit user queries only. No current-track fallback, permanent lyric
// cache, playback side effects or renderer-provided download addresses.
export class AmllSearch {
  private candidates = new Map<string, Candidate>()
  private cache = new Map<string, Record<string,unknown>>()
  clear() {
    this.candidates.clear()
    this.cache.clear()
  }
  private async get(key: string, query: Record<string,string>, signal: AbortSignal) {
    signal.throwIfAborted()
    const cached = this.cache.get(key)
    if (cached) return cached
    const row = await request(query, signal)
    signal.throwIfAborted()
    if (row) {
      candidate(row, key.startsWith('AMLL:') ? undefined : key)
      if (key.startsWith('AMLL:') && row.id !== Number(query.id)) throw Error('Changed entry')
      if (row.format !== 'ttml' || typeof row.lyrics !== 'string' || !row.lyrics) throw Error('Missing TTML')
      if (this.cache.size >= 4) this.cache.delete(this.cache.keys().next().value!)
      this.cache.set(key, row)
    }
    return row
  }
  async find(keyword: string, signal: AbortSignal) {
    const q = keyword.trim()
    if (!q || q.length > 256 || /^(?:[A-Za-z]:[\\/]|\\\\|\/|[a-z]+:\/\/)/i.test(q)) throw Error('Invalid query')
    const match = /^(QQ|NC):([a-z0-9]{1,48})$/i.exec(q)
    const items: Candidate[] = []
    let partial = false
    if (match) {
      const qq = match[1].toUpperCase() === 'QQ'
      const identity = (qq ? 'QQ:' : 'NC:') + match[2]
      const row = await this.get(identity, { [qq ? 'qqMusicId' : 'ncmMusicId']: match[2] }, signal)
      if (row) items.push(candidate(row, identity))
    } else {
      if (/^(?:QQ|NC):/i.test(q)) throw Error('Invalid ID')
      const page = await request({ q, pageSize: '30' }, signal, true)
      if (page && !Array.isArray(page.items)) throw Error('Missing entries')
      if (page && Array.isArray(page.items)) {
        partial = !!obj(page.pagination).hasMore || page.items.length > 30
        for (const record of page.items.slice(0, 30)) {
          const item = candidate(obj(record))
          if (!items.some(other => other.id === item.id)) items.push(item)
        }
      }
    }
    signal.throwIfAborted()
    this.candidates.clear()
    const matches = items.map(item => {
      const key = randomUUID()
      this.candidates.set(key, item)
      return { ...item, key }
    })
    return { online: true, count: items.length, matches, partial }
  }
  async select(key: string, signal: AbortSignal) {
    const item = this.candidates.get(key)
    if (!item) throw Error('Unknown candidate')
    const hit = item.exact && this.cache.get(item.identity)
    const row = hit || await this.get('AMLL:' + item.id, { id: String(item.id) }, signal)
    if (!row || row.id !== item.id || typeof row.lyrics !== 'string') throw Error('Changed entry')
    const current = candidate(row, item.exact ? item.identity : undefined)
    if (item.title !== current.title || item.artist !== current.artist || item.album !== current.album ||
      current.identity !== item.identity) throw Error('Changed candidate')
    const parsed = await decodeLyrics(Buffer.from(row.lyrics), 'ttml')
    signal.throwIfAborted()
    if (!parsed.voices?.length || this.candidates.get(key) !== item) throw Error('Invalid lyrics')
    parsed.voices[0].documentMeta = {
      song: { title: item.title, artist: item.artist, album: item.album }, source: 'imported'
    }
    return parsed.voices
  }
}

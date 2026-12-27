import { randomUUID } from 'node:crypto'
import { open, opendir, realpath } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join, relative, sep } from 'node:path'
import { load } from 'cheerio'
import { zipSync } from 'fflate'
import { serializeFia } from '../../core/foliaProject'
import { parseLyric, type Line } from '../../core/lyrics'
import { stamp } from '../../core/neteaseLyrics'
import type { Local } from '../../shared/model'
import { decodeLyrics } from './decodeLyrics'
import type { LyricsData } from './lyricFormats'
import { sidecar } from './localLyrics'
import { textFormat } from './sourceLyrics'

type Item = { file: string; title: string; artist: string; album: string; ids: string[]; changed: number }
const fold = (text: string) => text.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')

export function amllIds(track?: Local) {
  const ids: string[] = []
  if (track?.source === 'QQ' || track?.source === 'NC') {
    for (const id of [track.remote?.mid, track.remote?.id, track.remote?.songId, track.resourceId]) {
      if (typeof id !== 'string' && typeof id !== 'number') continue
      const key = track.source + ':' + id
      if (/^[a-z0-9]{1,48}$/i.test(String(id)) && !ids.includes(key)) ids.push(key)
    }
  }
  return ids
}

async function header(file: string): Promise<Item | undefined> {
  const handle = await open(file, 'r')
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || !stat.size || stat.size > 4000000) return
    const head = Buffer.alloc(Math.min(stat.size, 16384))
    const { bytesRead } = await handle.read(head)
    const xml = head.toString('utf8', 0, bytesRead)
    if (!/<(?:tt:)?tt[\s>]/i.test(xml)) return
    const title: string[] = [], artist: string[] = [], album: string[] = [], ids: string[] = []
    const $ = load(xml.split(/<(?:tt:)?body[\s>]/i, 1)[0], { xml: true })
    $('*').each((_, node) => {
      if (!('name' in node) || !/(?:^|:)meta$/i.test(node.name)) return
      const value = $(node).attr('value')?.trim()
      if (!value || value.length > 256) return
      switch ($(node).attr('key')) {
        case 'musicName': title.push(value); break
        case 'artists':
        case 'artist': artist.push(value); break
        case 'album': album.push(value); break
        case 'ncmMusicId': ids.push('NC:' + value); break
        case 'qqMusicId': ids.push('QQ:' + value)
      }
    })
    const stem = basename(file, extname(file))
    const platform = basename(dirname(file))
    if (/^(?:ncm|qq)(?:-lyrics)?$/i.test(platform) && /^[a-z0-9]{1,48}$/i.test(stem))
      ids.push((/^qq/i.test(platform) ? 'QQ:' : 'NC:') + stem)
    return {
      file, title: title.join(' · ').slice(0, 320) || stem, artist: artist.join(', ').slice(0, 320),
      album: album.join(' · ').slice(0, 320), ids: [...new Set(ids)].slice(0, 24), changed: stat.mtimeMs
    }
  } finally {
    await handle.close()
  }
}

// Folder consent lasts only in this process. IPC receives opaque selection keys, never a path.
export class LocalAmllIndex {
  private folder = ''
  private records = new Map<string, Item>()
  private partial = false
  clear() {
    this.folder = ''
    this.records.clear()
    this.partial = false
  }
  async scan(folder: string, signal: AbortSignal) {
    const root = await realpath(folder)
    const dirs = [root]
    const records = new Map<string, Item>()
    let visited = 0
    let partial = false
    const batch: string[] = []
    async function flush() {
      signal.throwIfAborted()
      const items = await Promise.all(batch.splice(0).map(file => header(file).catch(() => undefined)))
      for (const item of items) if (item) records.set(randomUUID(), item)
    }
    while (dirs.length && !partial) {
      const dir = dirs.pop()!
      for await (const entry of await opendir(dir)) {
        signal.throwIfAborted()
        if (++visited > 60000) { partial = true; break }
        if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue
        const path = join(dir, entry.name)
        if (entry.isDirectory() && relative(root, path).split(sep).length <= 6) dirs.push(path)
        if (entry.isFile() && /\.(?:ttml|amll)$/i.test(entry.name)) batch.push(path)
        if (batch.length >= 8) await flush()
      }
    }
    await flush()
    signal.throwIfAborted()
    this.folder = root
    this.records = records
    this.partial = partial
  }
  find(keyword: string, track?: Local) {
    const ids = amllIds(track)
    const query = keyword.trim()
    const byId = /^(qq|nc|ncm)\s*[:：]\s*([a-z0-9]{1,48})$/i.exec(query)
    const required = byId && (/^qq$/i.test(byId[1]) ? 'QQ:' : 'NC:') + byId[2]
    const terms = fold(query || track?.title || '').split(/\s+/).filter(Boolean)
    const matches = []
    for (const [key, item] of this.records) {
      const { title, artist, album } = item
      const known = item.ids.filter(id => /^(?:QQ|NC):[a-z0-9]{1,48}$/i.test(id))
      const matched = required ? known.find(id => id === required) : query
        ? known.find(id => id.slice(3) === query) : ids.find(id => known.includes(id))
      const exact = !!matched
      const value = fold([title, artist, album, ...item.ids].join(' '))
      if (exact || (!required && terms.every(term => value.includes(term)))) {
        const score = exact ? 2 : track?.artist && fold(artist) === fold(track.artist) ? 1 : 0
        matches.push({ key, title, artist, album, exact, score, identity: matched ?? known[0] })
      }
    }
    return {
      indexed: this.records.size, partial: this.partial, count: matches.length,
      matches: matches.sort((a,b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, 60)
    }
  }
  async select(key: string) {
    const item = this.records.get(key)
    if (!item) throw Error('Invalid candidate')
    const file = await realpath(item.file)
    const part = relative(this.folder, file)
    if (!part || part.startsWith('..') || isAbsolute(part)) throw Error('Invalid location')
    const handle = await open(file, 'r')
    try {
      const stat = await handle.stat()
      if (!stat.isFile() || stat.mtimeMs !== item.changed || stat.size > 4000000) throw Error('File changed')
      const data = Buffer.alloc(stat.size)
      if ((await handle.read(data)).bytesRead !== data.length) throw Error('Incomplete')
      const parsed = await decodeLyrics(data, 'ttml')
      if (!parsed.voices?.length || this.records.get(key) !== item) throw Error('Invalid candidate')
      parsed.voices[0].documentMeta = { song: { title: item.title, artist: item.artist, album: item.album }, source: 'imported' }
      return parsed.voices
    } finally {
      await handle.close()
    }
  }
}

function component(value: string) {
  const result = Array.from(value.replace(/[\p{Cc}<>:"/\\|?*]/gu, '_')).slice(0, 90).join('').trim().replace(/[. ]+$/, '')
  return /^(?:con|nul|prn|aux|com\d|lpt\d)(?:\.|$)/i.test(result) ? '_' + result : result || '_'
}

function enhanced(lines: Line[], kind: 'text' | 'sub' | 'roman') {
  const clock = (time: number) => stamp(Math.round(time * 1000)).replace('[','<').replace(']','>')
  return lines.flatMap(line => {
    const body = line[kind]
    if (!body) return []
    const words = kind === 'text' ? line.words : kind === 'sub' ? line.subWords : line.romanWords
    const timed = words?.length && words.map(word => word.text).join('') === body &&
      !(kind === 'text' && line.estimatedWordTiming)
    const value = timed ? words.map(w => clock(w.startTime) + w.text).join('') + clock(words.at(-1)!.endTime) : body
    return [stamp(Math.round(line.time * 1000)) + value.replace(/[\r\n]/g,' ')]
  }).join('\n')
}

async function embedded(track: Local) {
  if (!track.lyric) return
  const data = await decodeLyrics(Buffer.from(track.lyric), textFormat(track.lyric))
  return { ...data, translation: data.translation || track.translation }
}

// This is intentionally offline: a cache miss must never initiate a provider request.
function libraryFolder(track: Local) {
  if (!track.path || !track.folderRoot || !track.folder) return ''
  // Only use the scan's display hierarchy. Do not derive folders from an absolute path.
  const parts = track.folder.split('/')
  if (parts.length > 16 || parts.some(p => !p.trim() || /^(?:\.|\.\.)$/.test(p.trim()) || /[\\:\p{Cc}]/u.test(p))) return ''
  const name = parts.map(component).join('/')
  return name.length > 380 ? '' : name + '/'
}
export async function lyricArchive(
  tracks: Local[], cached: (track: Local) => LyricsData | undefined, signal: AbortSignal, folders = false
) {
  const files: Record<string, Uint8Array> = Object.create(null)
  const used = new Set<string>()
  const serial = new Map<string, number>()
  const report: { name: string; result: string }[] = []
  let bytes = 0, count = 0
  for (const track of tracks) {
    signal.throwIfAborted()
    const source = track.path ? 'local' : component(track.source || 'unknown')
    const folder = folders ? libraryFolder(track) : ''
    const base = source + '/' + folder + component([track.artist, track.title].filter(Boolean).join(' - '))
    const key = fold(base)
    let name = base, n = serial.get(key) ?? 1
    while (used.has(fold(name))) name = base + ' (' + (++n) + ')'
    used.add(fold(name))
    serial.set(key, n)
    const note = (result: string) => report.push({ name, result })
    if (track.restricted || track.video || track.programId || (!track.path && track.noDownload)) {
      note('unavailable')
      continue
    }
    try {
      const data = track.path
        ? await sidecar(track.path, signal, () => embedded(track))
        : cached(track)
      if (!data) { note(track.path ? 'missing' : 'not-cached'); continue }
      const lines = parseLyric(data.lyric, data.translation, data.roman, data.voices, data.kana)
        .filter(l => !l.kind && l.time >= 0)
      if (!lines.length) { note('no-timing'); continue }
      const song = { title: track.title, artist: track.artist, album: track.album }
      const fia = serializeFia(lines, track.duration, { song, source: track.path ? 'local' : 'online' })
      const entries = [
        ['.fia', fia], ['.lrc', enhanced(lines, 'text')], ['.trans.lrc', enhanced(lines, 'sub')],
        ['.roma.lrc', enhanced(lines, 'roman')]
      ].filter(([, text]) => text).map(([suffix, text]) => [name + suffix, Buffer.from(text)] as const)
      const size = entries.reduce((sum, [, buf]) => sum + buf.length, 0)
      if (bytes + size > 32 * 1024 * 1024) { note('size-limit'); continue }
      for (const [file, buf] of entries) files[file] = buf
      bytes += size
      count++
      note('exported')
    } catch {
      signal.throwIfAborted()
      note('invalid')
    }
  }
  signal.throwIfAborted()
  files['manifest.json'] = Buffer.from(JSON.stringify({ version: 1, count, entries: report }, null, 2))
  return { count, skipped: report.length - count, bytes: zipSync(files, { level: 0 }) }
}

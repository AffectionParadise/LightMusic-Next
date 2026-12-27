import type { Local } from '../../shared/model'
import type { LyricsData } from '../../services/lyrics/lyricFormats'
import type { MemoryDetail, SourceMemory } from '../../shared/storage'

type CatalogueValue = { value: { item: { source?: string; kind: string } }; estimate?: number }
type MemorySource = { source: string; active: boolean }
type CachedLyric = { source: string; expires: number; bytes: number; data: LyricsData }
const ttl = 120000
export class MemoryRecords {
  private lyrics = new Map<string, CachedLyric>()
  private generation = 0
  private sourceGeneration = new Map<string, number>()
  constructor(
    private browse: Map<string, unknown>,
    private details: Map<string, CatalogueValue>
  ) {}
  private expire() {
    const now = Date.now()
    for (const [k, v] of this.lyrics) if (v.expires <= now) this.lyrics.delete(k)
  }
  cachedLyrics(track: Local) {
    this.expire()
    if (!track.source || !track.remote || track.path || track.restricted || track.noDownload || track.video) return
    return this.lyrics.get(JSON.stringify([track.source, track.id]))?.data
  }
  async lyric(
    track: Local,
    signal: AbortSignal,
    read: (track: Local, signal: AbortSignal) => Promise<LyricsData | undefined>,
    allowed: () => boolean
  ) {
    signal.throwIfAborted()
    const source = track.source
    if (!allowed() || !source || !track.remote || track.restricted || track.path || track.video)
      return read(track, signal)
    this.expire()
    const id = JSON.stringify([source, track.id])
    const hit = this.lyrics.get(id)
    if (hit) return hit.data
    const generation = this.generation
    const revision = this.sourceGeneration.get(source)
    const result = await read(track, signal)
    signal.throwIfAborted()
    if (
      !result?.lyric ||
      result.graphic ||
      !allowed() ||
      generation !== this.generation ||
      revision !== this.sourceGeneration.get(source)
    )
      return result
    // Copy only what the lyric renderer accepts. Native download bytes,
    // signed links, account state and the original media stay out of this map.
    const { lyric, translation, roman, kana, format, voices, rawTtml, sourceText } = result
    const data = { lyric, translation, roman, kana, format, voices, rawTtml, sourceText }
    const bytes = Buffer.byteLength(JSON.stringify(data))
    if (bytes <= 256 * 1024) {
      if (this.lyrics.size >= 24) this.lyrics.delete(this.lyrics.keys().next().value!)
      this.lyrics.set(id, { source, expires: Date.now() + ttl, bytes, data })
    }
    return result
  }
  private *entries() {
    this.expire()
    for (const [key, v] of this.lyrics)
      yield { key, source: v.source, type: 'lyrics' as const, bytes: v.bytes, playlist: false }
    for (const [key, record] of this.browse) {
      const [source, kind] = JSON.parse(key)
      yield {
        key,
        source: String(source),
        type: 'browse' as const,
        playlist: /playlist/i.test(kind),
        bytes: (record as { estimate?: number } | undefined)?.estimate ?? 0
      }
    }
    for (const [
      key,
      {
        value: { item }, estimate
      }
    ] of this.details)
      yield {
        key,
        source: item.source || 'NC',
        type: 'details' as const,
        playlist: item.kind === 'playlist',
        bytes: estimate ?? 0
      }
  }
  report(sources: MemorySource[], mix: number): MemoryDetail {
    const rows = new Map<string, SourceMemory>()
    for (const entry of sources)
      rows.set(entry.source, { ...entry, browse: 0, details: 0, lyrics: 0, bytes: 0 })
    let playlists = 0,
      lyricCount = 0,
      lyricBytes = 0,
      shared = 0
    for (const entry of this.entries()) {
      const row = rows.get(entry.source)
      if (row) {
        row[entry.type]++
        row.bytes += entry.bytes
      } else shared++
      if (entry.playlist) playlists++
      if (entry.type === 'lyrics') {
        lyricCount++
        lyricBytes += entry.bytes
      }
    }
    return { sources: [...rows.values()], mix, playlists, lyricCount, lyricBytes, shared }
  }
  clear(kind: 'lyrics' | 'playlists' | 'source', source?: string) {
    if (kind === 'lyrics') {
      this.generation++
      this.sourceGeneration.clear()
    } else if (kind === 'source' && source) {
      this.sourceGeneration.set(source, (this.sourceGeneration.get(source) ?? 0) + 1)
    }
    let count = 0
    for (const entry of this.entries()) {
      if (
        kind === 'source'
          ? entry.source !== source
          : kind === 'lyrics'
            ? entry.type !== 'lyrics'
            : !entry.playlist
      )
        continue
      if (this[entry.type].delete(entry.key)) count++
    }
    return count
  }
}

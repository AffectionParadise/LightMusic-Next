import type {
  ImportedSong, LibraryEntry, LibraryPage, LibraryQuery, RemoteSong, ServerInfo
} from '../../shared/connections'
import { responseBytes } from '../../services/media/remote'
import { retainEntry, serverEdits, versionOf } from './serverEdits'

type Row = Record<string, unknown>
type Request = (resource: string, params: Record<string, string>, signal: AbortSignal) => Promise<Response>
type FetchData = (method: string, params?: Record<string, string>) => Promise<Row>
const object = (v: unknown): Row => v && typeof v === 'object' && !Array.isArray(v) ? v as Row : {}
const list = (v: unknown): Row[] => Array.isArray(v) ? v.map(object) : []
const text = (v: unknown) => typeof v === 'string' ? v.replace(/[\p{Cc}]/gu, ' ').trim().slice(0, 255) : ''
const key = (v: unknown) => typeof v === 'string' && v.length <= 255 && !/[\p{Cc}]/u.test(v) ? v :
  typeof v === 'number' && Number.isSafeInteger(v) ? String(v) : ''
const size = 24
const optional = async <T>(job: Promise<T>, signal: AbortSignal) => {
  try { return await job } catch { signal.throwIfAborted() }
}

export function navidrome(request: Request, signal: AbortSignal) {
  const get: FetchData = async (method, params = {}) => {
    const response = await request(method, params, signal)
    const bytes = await responseBytes(response, 4 * 1024 * 1024)
    const data = object(object(JSON.parse(bytes.toString('utf8')))['subsonic-response'])
    if (data.status !== 'ok') throw Error('auth')
    return data
  }
  const extra = (method: string, params?: Record<string, string>) =>
    optional(get(method, params), signal)
  return {
    edits: (username: string) => serverEdits(get, username),
    async scrobble(id: string, submission: boolean) {
      await get('scrobble', { id, submission: String(submission) })
    },
    async profile(username: string): Promise<ServerInfo> {
      const [ping, extensions, who, dirs] = await Promise.all([
        extra('ping'), extra('getOpenSubsonicExtensions'), extra('getUser', { username }), extra('getMusicFolders')
      ])
      const user = object(who?.user)
      const same = user.username === username
      return {
        version: text(ping?.version),
        server: [text(ping?.type), text(ping?.serverVersion)].filter(Boolean).join(' '),
        extensions: list(extensions?.openSubsonicExtensions).map(v => text(v.name)).filter(Boolean).slice(0, 24),
        folders: list(object(dirs?.musicFolders).musicFolder).map(v => text(v.name)).filter(Boolean).slice(0, 40),
        download: same && typeof user.downloadRole === 'boolean' ? user.downloadRole : undefined,
        stream: same && typeof user.streamRole === 'boolean' ? user.streamRole : undefined
      }
    },
    async browse(query: LibraryQuery, username?: string): Promise<{ items: RemoteSong[]; library: LibraryPage }> {
      const { page, value, view } = query
      const position = page * size
      const library: LibraryPage = { ...query, entries: [], more: false }
      let source: Row[], kind: LibraryEntry['view'] | undefined, paged = false
      if (view === 'songs' || view === 'albums' || view === 'artists') {
        const target = view === 'songs' ? 'song' : view === 'albums' ? 'album' : 'artist'
        if (target !== 'song') kind = target
        const result = await get('search3', {
          query: value.trim(), albumCount: '0', artistCount: '0', songCount: '0',
          [target + 'Count']: String(size + 1), [target + 'Offset']: String(position)
        })
        source = list(object(result.searchResult3)[target])
        paged = true
      } else if (view === 'playlists') {
        source = list(object((await get('getPlaylists')).playlists).playlist)
          .filter(row => text(row.name).toLowerCase().includes(value.trim().toLowerCase()))
        kind = 'playlist'
      } else if (view === 'random') {
        source = list(object((await get('getRandomSongs', { size: String(size) })).randomSongs).song)
      } else if (view === 'starred') {
        source = list(object((await get('getStarred2')).starred2).song)
      } else if (view === 'album' || view === 'artist' || view === 'playlist') {
        const endpoint = { album: 'getAlbum', artist: 'getArtist', playlist: 'getPlaylist' }[view]
        const result = object((await get(endpoint, { id: value }))[view])
        if (result.id !== undefined && key(result.id) !== value) throw Error('badData')
        if (view === 'playlist' && username && result.owner === username && result.id === value)
          library.revision = versionOf(result)
        source = list(result[view === 'artist' ? 'album' : view === 'album' ? 'song' : 'entry'])
        if (view === 'artist') kind = 'album'
        library.title = text(result.name) || text(result.title)
        const artwork = key(result.coverArt)
        if (artwork) library.cover = await optional(thumbnail(request, artwork, signal), signal)
      } else {
        source = list(object((await get('getAlbumList2', {
          type: view, offset: String(position), size: String(size + 1)
        })).albumList2).album)
        kind = 'album'
        paged = true
      }
      const start = paged ? 0 : position
      library.more = view !== 'random' && source.length > start + size
      const items: RemoteSong[] = []
      const seen = new Set<string>()
      for (const [i, row] of source.slice(start, start + size).entries()) {
        const id = key(row.id), title = text(row.title) || text(row.name), artist = text(row.artist)
        if (!id || !title || (view !== 'playlist' && seen.has(id)) || row.isVideo === true) continue
        seen.add(id)
        if (kind) library.entries.push({ id, title, artist, view: kind })
        else items.push(retainEntry(library, { id, title, artist, album: text(row.album),
          duration: typeof row.duration === 'number' && row.duration > 0 ? row.duration : 0 }, row, start + i))
      }
      return { items, library }
    },
    async lyrics(song: RemoteSong): Promise<Pick<ImportedSong, 'lyric' | 'translation'>> {
      const result = await extra('getLyricsBySongId', { id: song.id })
      const structured = structuredLyrics(object(result?.lyricsList).structuredLyrics)
      if (structured.lyric) return structured
      const fallback = await extra('getLyrics', { artist: song.artist, title: song.title })
      const lyric = object(fallback?.lyrics).value
      return typeof lyric === 'string' && lyric.trim() && lyric.length <= 512000 ? { lyric: lyric.trim() } : {}
    }
  }
}

// Transport a small image only. Authenticated service URLs never enter the renderer.
async function thumbnail(request: Request, id: string, signal: AbortSignal) {
  const response = await request('getCoverArt', { id, size: '96' }, signal)
  const bytes = await responseBytes(response, 128 * 1024)
  const type = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? 'jpeg'
    : bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'png'
    : bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP' ? 'webp' : ''
  return type ? 'data:image/' + type + ';base64,' + bytes.toString('base64') : undefined
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 86400000
const stamp = (ms: number) => {
  const time = Math.max(0, Math.round(ms))
  return String(Math.floor(time / 60000)).padStart(2, '0') + ':' + ((time % 60000) / 1000).toFixed(3).padStart(6, '0')
}
const words = (v: unknown) => typeof v === 'string' ? v.replace(/[\r\n\0]/g, ' ') : ''

// OpenSubsonic songLyrics v1/v2 uses milliseconds. Keep separate translation
// lines and choose the main agent when several cue lines share an index.
export function structuredLyrics(input: unknown): Pick<ImportedSong, 'lyric' | 'translation'> {
  const candidates = list(input).slice(0, 32).map(row => {
    const offset = finite(row.offset) ? row.offset : 0
    const agents = new Set(list(row.agents).filter(a => a.role === 'main').map(a => a.id))
    const keyed = new Map<number, Row>()
    for (const cue of list(row.cueLine)) {
      if (typeof cue.index !== 'number' || !list(cue.cue).some(c => finite(c.start))) continue
      if (!keyed.has(cue.index) || agents.has(cue.agentId)) keyed.set(cue.index, cue)
    }
    const lines = list(row.line)
    const rows = lines.length ? lines : [...keyed.values()]
    let timed = false
    const output = rows.flatMap((line, index) => {
      const group = lines.length ? keyed.get(index) : line
      const cues = list(group?.cue).filter(c => finite(c.start) && words(c.value))
      const start = group?.start ?? cues[0]?.start ?? line.start
      const plain = words(line.value).trim()
      if (!cues.length && !plain) return []
      if (!finite(start) || (row.synced === false && !cues.length)) return [plain]
      timed = true
      const lyric = cues.length ? cues.map(c => '<' + stamp(Number(c.start) + offset) + '>' + words(c.value)).join('') : plain
      const end = cues.at(-1)?.end ?? group?.end
      return ['[' + stamp(start + offset) + ']' + lyric + (cues.length && finite(end) ? '<' + stamp(end + offset) + '>' : '')]
    }).join('\n')
    return { kind: row.kind, output, rank: keyed.size ? 2 : timed ? 1 : 0 }
  }).filter(v => v.output.trim() && v.output.length <= 512000).sort((a, b) => b.rank - a.rank)
  const selected = candidates.find(v => v.kind === 'main') ??
    candidates.find(v => v.kind !== 'translation' && v.kind !== 'pronunciation') ?? candidates[0]
  if (!selected) return {}
  const translation = candidates.find(v => v !== selected && v.kind === 'translation')
  return { lyric: selected.output, ...(translation && { translation: translation.output }) }
}

import type { Local } from '../../shared/model'
import { rankSources } from '../../core/match'
import { decodeLyrics, sidecar, lyricQuality } from './localLyrics'
import { textFormat } from './sourceLyrics'
import type { LyricsData } from './lyricFormats'

type Providers = {
  search: (q: string, source: string, page: number, signal: AbortSignal) => Promise<Local[]>
  lyrics: (track: Local, signal: AbortSignal) => Promise<LyricsData | undefined>
}

async function embedded(t: Local) {
  if (!t.lyric) return
  const data = await decodeLyrics(Buffer.from(t.lyric), textFormat(t.lyric)).catch(() => undefined)
  if (data && lyricQuality(data))
    return { ...data, translation: data.translation || t.translation, sourceText: t.lyric }
}

// Keep only the title and artist in the search query. No directory names,
// local identifiers, artwork or audio are sent to a provider.
function reference(t: Local) {
  const title = (t.tagTitle || t.title).trim(),
    artist = t.artist.trim()
  if (
    !artist ||
    !title ||
    /^(?:未知(?:艺术家|歌手)?|unknown(?: artist)?|various artists)$/i.test(artist) ||
    /[\\:\r\n]|(?:^|\s)\.\.?\//.test(title + artist) ||
    title.length + artist.length > 180
  )
    return
  return { ...t, title, artist, source: undefined }
}

export async function resolveLyrics(
  t: Local,
  allowOnline: boolean,
  signal: AbortSignal,
  providers: Providers,
  priority = 'local'
): Promise<LyricsData | undefined> {
  signal.throwIfAborted()
  if (!t.path) return onlineLyrics(t, signal, providers)
  const local = () => sidecar(t.path!, signal, () => embedded(t))
  const online = () => onlineLyrics(t, signal, providers)
  const preferOnline = priority === 'online' && allowOnline && !t.video
  const data = await (preferOnline ? online() : local())
  signal.throwIfAborted()
  if (data || !allowOnline || t.video) return data
  const fallback = await (preferOnline ? local() : online())
  signal.throwIfAborted()
  return fallback
}

async function onlineLyrics(t: Local, signal: AbortSignal, providers: Providers) {
  if (t.remote) {
    const direct = await providers.lyrics(t, signal).catch(() => undefined)
    signal.throwIfAborted()
    if (direct && lyricQuality(direct)) return direct
  }
  if (!t.path) return embedded(t)
  const ref = reference(
    t.localMatch
      ? {
          ...t,
          title: t.localMatch.title || t.title,
          artist: t.artist || t.localMatch.artist || '',
          album: t.album || t.localMatch.album || ''
        }
      : t
  )
  if (!ref) return
  return lookupLyrics(ref, signal, providers)
}

async function lookupLyrics(ref: Local, signal: AbortSignal, providers: Providers, playerSource?: string) {
  const budget = AbortSignal.any([signal, AbortSignal.timeout(12500)])
  const query = ref.title + ' ' + ref.artist
  const sources = playerSource === 'NC' ? ['NC', 'QQ', 'KG', 'KW', 'MG'] : ['QQ', 'NC', 'KG', 'KW', 'MG']
  let plain: LyricsData | undefined
  for (const source of sources) {
    if (budget.aborted) break
    const window = AbortSignal.any([budget, AbortSignal.timeout(4200)])
    const matches = await providers.search(query, source, 1, window).catch(() => [])
    signal.throwIfAborted()
    const hit = rankSources(ref, matches)[0]
    if (!hit || hit.score < 6 || window.aborted) continue
    const data = await providers.lyrics(hit.t, window).catch(() => undefined)
    signal.throwIfAborted()
    if (!data || (playerSource && data.graphic)) continue
    const quality = lyricQuality(data)
    if (quality >= 2 || (quality && !playerSource)) return data
    if (quality) plain ??= data
  }
  return plain
}

// SMTC supplies credits, not a library path, provider id or timed text. Only
// open files already present in the user's library, never paths from a player.
export async function mediaLyrics(
  song: Pick<Local, 'title' | 'artist' | 'album' | 'duration'>,
  library: Record<string, Local>,
  online: boolean,
  preferred: string,
  signal: AbortSignal,
  providers: Providers
) {
  signal.throwIfAborted()
  const { title, artist, album, duration } = song
  const ref = reference({ title, artist, album, duration, id: '', format: '' })
  if (!ref || !ref.duration || [title, artist].some((s) => s.trim().startsWith('/'))) return
  const local = Object.values(library).filter(
    (t) => t.path && !t.missing && !t.video && (!t.duration || Math.abs(t.duration - ref.duration) <= 3)
  )
  const hit = rankSources({ ...ref, source: 'SMTC' }, local)[0]
  let plain: LyricsData | undefined
  if (hit && hit.score >= 6) {
    const data = await resolveLyrics(hit.t, false, signal, providers).catch(() => undefined)
    signal.throwIfAborted()
    if (data && !data.graphic) {
      const quality = lyricQuality(data)
      if (quality >= 2) return data
      if (quality) plain = data
    }
  }
  if (!online) return plain
  const remote = await lookupLyrics(ref, signal, providers, preferred)
  return remote && lyricQuality(remote) >= 2 ? remote : (plain ?? remote)
}

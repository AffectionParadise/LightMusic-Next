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
  providers: Providers
): Promise<LyricsData | undefined> {
  signal.throwIfAborted()
  if (t.path) {
    const local = await sidecar(t.path, signal, () => embedded(t))
    signal.throwIfAborted()
    if (local) return local
    if (!allowOnline || t.video) return
  }
  if (t.remote) {
    const direct = await providers.lyrics(t, signal).catch(() => undefined)
    signal.throwIfAborted()
    if (direct && lyricQuality(direct)) return direct
  }
  if (!t.path) return embedded(t)
  const ref = reference(t)
  if (!ref) return
  const budget = AbortSignal.any([signal, AbortSignal.timeout(12500)])
  const query = ref.title + ' ' + ref.artist
  for (const source of ['QQ', 'NC', 'KG', 'KW', 'MG']) {
    if (budget.aborted) break
    const window = AbortSignal.any([budget, AbortSignal.timeout(4200)])
    const matches = await providers.search(query, source, 1, window).catch(() => [])
    signal.throwIfAborted()
    const hit = rankSources(ref, matches)[0]
    if (!hit || hit.score < 6 || window.aborted) continue
    const data = await providers.lyrics(hit.t, window).catch(() => undefined)
    signal.throwIfAborted()
    if (data && lyricQuality(data)) return data
  }
}

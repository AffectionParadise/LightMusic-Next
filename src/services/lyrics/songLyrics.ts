import { lyricProviders, playerChoices, type LookupReport } from '../../shared/playerChoices'
import type { Local } from '../../shared/model'
import { rankSources, sameRecording } from '../../core/match'
import { decodeLyrics, sidecar, lyricQuality } from './localLyrics'
import { textFormat } from './sourceLyrics'
import type { LyricsData } from './lyricFormats'
import { remoteTrack } from '../media/remote'

type Providers = {
  progress?: (report: LookupReport) => void
  search: (q: string, source: string, page: number, signal: AbortSignal) => Promise<Local[]>
  lyrics: (track: Local, signal: AbortSignal) => Promise<LyricsData | undefined>
}

async function embedded(t: Local) {
  if (!t.lyric) return
  const data = await decodeLyrics(Buffer.from(t.lyric), textFormat(t.lyric)).catch(() => undefined)
  if (data && lyricQuality(data))
    return { ...data, translation: data.translation || t.translation, sourceText: t.lyric }
}

// A manual choice resolves one source only. Callers can then keep an existing
// choice on a failed match, or use local data when a saved source is unavailable.
export async function selectedLocalLyrics(
  t: Local, signal: AbortSignal, lookup: Providers['lyrics'] | undefined, allowOnline: boolean,
  options: { lyricPreference: string; excludedLyrics?: string }
): Promise<LyricsData | undefined> {
  signal.throwIfAborted()
  if (!t.path || t.source || t.video || t.missing) return
  if (t.localLyricChoice === 'embedded') return embedded(t)
  if (t.localLyricChoice === 'sidecar') return sidecar(t.path, signal, undefined, options.lyricPreference)
  const id = t.localLyricMatchId
  if (t.localLyricChoice !== 'online' || !allowOnline || !lookup || !id || !/^[1-9]\d{0,19}$/.test(id) ||
      !lyricProviders.includes('NC') || options.excludedLyrics?.split(',').includes('NC')) return
  const [target] = remoteTrack('NC', id, t.tagTitle || t.title, t.artist, t.album, t.duration)
  if (!target) return
  const result = await lookup(target, AbortSignal.any([signal, AbortSignal.timeout(8000)]))
  signal.throwIfAborted()
  if (result && lyricQuality(result)) return { ...result, matchedSource: 'NC' }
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

function qualityStatus(quality:number) {
  return quality===3?'words':quality===2?'timed':quality?'plain':'missing'
}

export async function resolveLyrics(
  t: Local,
  allowOnline: boolean,
  signal: AbortSignal,
  providers: Providers,
  priority = 'local',
  options: Pick<typeof playerChoices,'lyricPreference'|'preferredLyrics'|'keepWordLyrics'|'crossLyrics'> &
    Partial<Pick<typeof playerChoices, 'excludedLyrics'>> = playerChoices,
  report: LookupReport = {}
): Promise<LyricsData | undefined> {
  signal.throwIfAborted()
  if (!t.path && t.source) delete report[t.source]
  const online = () => onlineLyrics(t, signal, providers, options.preferredLyrics, !t.path && options.crossLyrics !== 'off' ? report : undefined)
  if (!t.path) {
    const original = await online()
    signal.throwIfAborted()
    if (options.crossLyrics === 'off') return original
    const disabled = new Set(options.excludedLyrics?.split(','))
    const initial = original ? lyricQuality(original) : 0
    const skip = (reason:'excluded'|'retained'|'incomplete')=>{
      for(const source of lyricProviders) if(source!==t.source) report[source]=disabled.has(source)?'disabled':reason
      return original
    }
    if(t.source && lyricProviders.includes(t.source) && (initial || report[t.source] !== 'error')) report[t.source]=qualityStatus(initial)
    if (!t.source || !lyricProviders.includes(t.source) ||
      !t.remote || t.restricted || t.video || original?.graphic) return skip('excluded')
    if ((initial && options.crossLyrics === 'missing') || (initial===3 && options.keepWordLyrics)) return skip('retained')
    const ref = reference(t)
    if (!ref) return skip('incomplete')
    const match = await matchAlternative(ref,t.source,signal,providers,options.preferredLyrics,report,disabled)
    if(!match) return original
    const quality = lyricQuality(match.data)
    return quality>initial || (quality===initial && match.source===options.preferredLyrics) ? {...match.data,matchedSource:match.source} : original
  }
  if(options.crossLyrics!=='off') for (const source of lyricProviders) report[source]='local'
  const local = () => sidecar(t.path!, signal, () => embedded(t), options.lyricPreference)
  if (t.localLyricChoice && !t.source && !t.video) {
    const selected = await selectedLocalLyrics(t, signal, providers.lyrics, allowOnline, options).catch(() => undefined)
    signal.throwIfAborted()
    if (selected && lyricQuality(selected)) return selected
    // Missing files or a disabled provider must not start a new cross-source search.
    return local()
  }
  const preferOnline = priority === 'online' && allowOnline && !t.video
  const data = await (preferOnline ? online() : local())
  signal.throwIfAborted()
  if (data || !allowOnline || t.video) return data
  const fallback = await (preferOnline ? local() : online())
  signal.throwIfAborted()
  return fallback
}

// Public music catalogues only. Each candidate must pass the same recording
// and duration checks as manual source replacement before we request lyrics.
const paused = new Map<string,number>()
async function matchAlternative(ref: Local, original: string, signal: AbortSignal, providers: Providers, preferred: string, report: LookupReport, disabled: Set<string>) {
  const budget=AbortSignal.any([signal,AbortSignal.timeout(9000)])
  const sources=lyricProviders.filter(id=>id!==original).sort((a,b)=>Number(b===preferred)-Number(a===preferred))
  let best: {data:LyricsData; source:string; score:number} | undefined
  for (const id of sources) if (disabled.has(id)) report[id]='disabled'
  for(const source of sources){
    if(disabled.has(source)) continue
    if(budget.aborted){ report[source]='budget'; continue }
    if(best && lyricQuality(best.data)===3){ report[source]='enough'; continue }
    const pausedUntil=paused.get(source)
    if(pausedUntil && Date.now()<pausedUntil){report[source]={pausedUntil};continue}
    const request=AbortSignal.any([budget,AbortSignal.timeout(3000)])
    report[source]='searching'
    providers.progress?.({...report})
    try {
      const matches=await providers.search(ref.title+' '+ref.artist,source,1,request)
      request.throwIfAborted()
      const hits=rankSources(ref,matches.filter(item=>item.source===source&&!item.restricted&&!item.video))
      // Providers sometimes return duplicate releases with only one usable lyric.
      // Try at most two distinct recordings within the original per-source budget.
      const attempted = new Set<string>()
      let highest = 0
      for (const hit of hits) {
        if (attempted.size >= 2 || hit.score < 6) break
        if (attempted.has(hit.t.id)) continue
        attempted.add(hit.t.id)
        request.throwIfAborted()
        const data = await providers.lyrics(hit.t, request)
        request.throwIfAborted()
        const quality=data && !data.graphic ? lyricQuality(data) : 0
        if(!data || !quality) continue
        highest = Math.max(highest, quality)
        const score=quality*1000 + hit.score*10 + Number(source===preferred)
        if(!best || score>best.score)best={data,source,score}
        if (quality >= 2) break
      }
      report[source]=qualityStatus(highest)
    } catch {
      signal.throwIfAborted()
      if (!budget.aborted) paused.set(source,Date.now()+30000)
      report[source]=request.aborted?'timeout':'error'
    }
  }
  signal.throwIfAborted()
  return best
}

async function onlineLyrics(t: Local, signal: AbortSignal, providers: Providers, preferred: string, report?: LookupReport) {
  if (t.remote) {
    const direct = await providers.lyrics(t, signal).catch(() => {
      if (report && t.source && lyricProviders.includes(t.source)) report[t.source]='error'
      return undefined
    })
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
  return lookupLyrics(ref, signal, providers, undefined, preferred)
}

async function lookupLyrics(ref: Local, signal: AbortSignal, providers: Providers, playerSource?: string, preferred?: string) {
  const budget = AbortSignal.any([signal, AbortSignal.timeout(12500)])
  const query = ref.title + ' ' + ref.artist
  const sources = playerSource === 'NC' ? ['NC', 'QQ', 'KG', 'KW', 'MG'] : ['QQ', 'NC', 'KG', 'KW', 'MG']
  let plain: LyricsData | undefined
  if(preferred) sources.sort((a,b)=>Number(b===preferred)-Number(a===preferred))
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
  providers: Providers,
  onLocalCover?: (cover: string) => void
): Promise<(LyricsData & { localCover?: string; onlineMatch?: boolean }) | undefined> {
  signal.throwIfAborted()
  const { title, artist, album, duration } = song
  const ref = reference({ title, artist, album, duration, id: '', format: '' })
  if (!ref || !ref.duration || [title, artist].some((s) => s.trim().startsWith('/'))) return
  const local = Object.values(library).filter(
    (t) => t.path && !t.missing && !t.video && (!t.duration || Math.abs(t.duration - ref.duration) <= 3)
  )
  const [hit, second] = rankSources({ ...ref, source: 'SMTC' }, local)
  // Some Windows sessions lose the thumbnail on rapid skips. Reuse only an
  // unambiguous local recording's cached file, never a player URL or path.
  const cover = hit?.t.cover
  const localCover = cover && /^light:\/\/cover\/[a-f0-9]{64}\.(png|jpeg|webp|bmp|gif|avif)$/.test(cover) &&
    (!second || second.score < hit.score) &&
    sameRecording({ ...ref, album: ref.album || hit.t.album }, hit.t) ? cover : undefined
  if (localCover) onLocalCover?.(localCover)
  const result = (data?: LyricsData) => localCover ? { lyric: '', ...data, localCover } : data
  let plain: LyricsData | undefined
  if (hit && hit.score >= 6) {
    const data = await resolveLyrics(hit.t, false, signal, providers).catch(() => undefined)
    signal.throwIfAborted()
    if (data && !data.graphic) {
      const quality = lyricQuality(data)
      if (quality >= 2) return result(data)
      if (quality) plain = data
    }
  }
  if (!online) return result(plain)
  const remote = await lookupLyrics(ref, signal, providers, preferred)
  if (remote && lyricQuality(remote) >= 2) return { ...remote, localCover, onlineMatch: true }
  return result(plain ?? remote)
}

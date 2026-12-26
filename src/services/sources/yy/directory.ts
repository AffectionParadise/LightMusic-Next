import type { Results } from '../../catalogue/catalogue'
import type { Local } from '../../../shared/model'
import { recommendation } from './videos'
import { picks, recommended } from './playlists'

const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/gu, '')
function matcher(term: string) {
  const parts = term.normalize('NFKC').trim().toLowerCase().split(/\s+/u).filter(Boolean)
  return (text: string) => {
    const normalized = normalize(text)
    return !!parts.length && parts.every((word) => normalized.includes(word))
  }
}

// This cache holds only anonymous catalogue metadata. Queries, responses with
// incomplete channel coverage and the website partition never enter it.
let directory: { until: number; songs: Local[] } | undefined
let generation = 0
export function clearDirectory() {
  generation++
  directory = undefined
}

async function load(signal: AbortSignal) {
  signal.throwIfAborted()
  if (directory && directory.until > Date.now()) return directory.songs
  const revision = generation
  const results = await Promise.allSettled(
    ['hot', 'yyKorean', 'yyCreators'].map((code) => recommendation(code, 1, signal, 100))
  )
  signal.throwIfAborted()
  const unique = new Map<string, Local>()
  for (const result of results)
    if (result.status === 'fulfilled') {
      for (const song of result.value.songs) if (!unique.has(song.id)) unique.set(song.id, song)
    }
  const songs = [...unique.values()]
  if (songs.length && results.every((r) => r.status === 'fulfilled') && generation === revision)
    directory = { songs, until: Date.now() + 180000 }
  return songs
}

export async function directoryVideos(term: string, page: number, signal: AbortSignal): Promise<Results> {
  const matches = matcher(term)
  const found = (await load(signal)).filter((t) => matches(t.title + ' ' + t.artist))
  signal.throwIfAborted()
  const start = (page - 1) * 30
  return {
    items: [],
    total: found.length,
    more: start + 30 < found.length,
    songs: found
      .slice(start, start + 30)
      .map((t) => ({ ...t, remote: { ...t.remote, catalogueMatch: true } }))
  }
}

export async function directoryPlaylists(
  term: string,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  signal.throwIfAborted()
  const matches = matcher(term)
  const ids = Object.entries(picks)
    .filter(([, title]) => matches(title))
    .map(([id]) => id)
  const result = await recommended(page, signal, ids)
  return {
    ...result,
    items: result.items.filter((t) => matches(t.name)).map((t) => ({ ...t, catalogueMatch: true }))
  }
}

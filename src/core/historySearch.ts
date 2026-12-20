import { cleanMusicText, musicTerms, searchFields } from './localMusic'
import type { HistoryIndex } from './historyView'
import type { Track } from '../shared/model'

// Separate the identity of a play from its searchable fields. A changing album or
// playlist must not duplicate the title, artist and current library metadata.
const width = 7
export type HistoryDictionary = { words: string[]; cells: Uint32Array }
export async function historyDocuments(
  data: Pick<HistoryIndex, 'timeline' | 'recent' | 'resume'>,
  tracks: Record<string, Track>,
  platform: (source: string) => string,
  cancelled: () => boolean
) {
  const words: string[] = [''],
    keys: string[] = []
  const ids = new Map<string, number>([['', 0]])
  function word(text?: string) {
    if (!text) return 0
    let id = ids.get(text)
    if (id === undefined) {
      id = words.length
      words.push(text)
      ids.set(text, id)
    }
    return id
  }
  const current = new Map<string, number>(),
    sources = new Map<string, number>()
  const legacy = new Set<string>()
  const cells = new Uint32Array((data.timeline.length + data.recent.length + data.resume.length) * width)
  let pos = 0,
    at = performance.now()
  for (const rows of [data.timeline, data.recent, data.resume]) {
    for (const row of rows) {
      if (rows !== data.timeline && row.started) continue
      if (!row.started) {
        if (legacy.has(row.key)) continue
        legacy.add(row.key)
      }
      let track = current.get(row.id)
      if (track === undefined) {
        track = Object.hasOwn(tracks, row.id) ? word(searchFields(tracks[row.id])) : 0
        current.set(row.id, track)
      }
      let source = sources.get(row.source)
      if (source === undefined) {
        source = word(platform(row.source))
        sources.set(row.source, source)
      }
      keys.push(row.key)
      cells[pos++] = word(row.title)
      cells[pos++] = word(row.artist)
      cells[pos++] = word(row.album)
      cells[pos++] = word(row.origin)
      cells[pos++] = source
      cells[pos++] = word(row.quality)
      cells[pos++] = track
      if (keys.length % 1024 === 0 && performance.now() - at > 6) {
        await new Promise((resolve) => setTimeout(resolve, 0))
        if (cancelled()) return
        at = performance.now()
      }
    }
  }
  return { keys, dictionary: { words, cells: cells.subarray(0, pos) } }
}

// The worker supplies phonetic aliases. Its failure path uses the same literal fields
// and row mapping without importing the language conversion library in the UI.
export function historyLookup(
  { words, cells }: HistoryDictionary,
  alias?: (word: string, latin: boolean) => string
) {
  const plain: string[] = [],
    phonetic: string[] = [],
    simplified: string[] = []
  return {
    count: cells.length / width,
    match(query: string) {
      const terms = musicTerms(query)
      const latin = terms.some((term) => /[a-zü]/i.test(term))
      const expanded = latin ? phonetic : simplified
      return (index: number) => {
        const start = index * width
        let text: string | undefined
        terms: for (const term of terms) {
          for (let j = start; j < start + width; j++) {
            const id = cells[j]
            if (!id) continue
            if ((plain[id] ??= cleanMusicText(words[id])).includes(term)) continue terms
            if (alias && (expanded[id] ??= phonetic[id] ?? alias(words[id], latin)).includes(term))
              continue terms
          }
          // Keep compact inputs such as "titleartist" matching across field boundaries.
          if (text === undefined) {
            text = ''
            for (let j = start; j < start + width; j++) text += plain[cells[j]] || ''
          }
          if (!text.includes(term)) return false
        }
        return true
      }
    }
  }
}

import { useEffect, useMemo, useRef, useState } from 'react'
import type { State } from '../../../../shared/model'
import type { HistoryEvent, HistoryPage } from '../../../../shared/playHistory'
import { channels } from '../../../../shared/sources'
import { localDay } from '../../../../core/listeningRange'
import { historyIndex, type HistoryIndex } from '../../../../core/historyView'
import { searchFields, musicTerms, cleanMusicText, matchesWords } from '../../../../core/localMusic'
import { api } from '../../audio/audio'

const empty: HistoryPage = { events: [], revision: 0, total: 0, undoUntil: 0 }
export const sourceName = (id: string, en: boolean) =>
  id && id !== 'local' ? (en ? id : channels[id as keyof typeof channels] || id) : en ? 'Local' : '本地'

export function useHistory(s: State) {
  const [page, setPage] = useState<HistoryPage>()
  const [week, weekly] = useState<{ days: number[]; ms: number; count: number }>()
  const [error, fail] = useState(false),
    [retry, again] = useState(0)
  const [today, day] = useState(localDay)
  const [undo, show] = useState(false)
  const previous = useRef<HistoryPage | undefined>(undefined)
  useEffect(() => {
    let live = true,
      busy = false
    async function read() {
      if (busy) return
      busy = true
      try {
        const [head, summary] = await Promise.all([
          api.historyPage(0),
          api.listeningReport({ kind: 'custom', day: today - 6, end: today }).catch(() => undefined)
        ])
        const prev = previous.current
        if (!live) return
        const events = [...head.events]
        if (summary) weekly({ days: summary.daily, ms: summary.ms, count: summary.count })
        // Clocks never change a past page. Structural changes invalidate the tail.
        const added = head.total - (prev?.total || 0)
        if (
          prev &&
          prev.tailRevision === head.tailRevision &&
          added >= 0 &&
          added < events.length &&
          prev.events[events.length - added - 1]?.key === events.at(-1)?.key
        ) {
          for (let i = events.length; i < head.total; i++) events.push(prev.events[i - added])
        } else
          while (events.length < head.total) {
            const next = await api.historyPage(events.length)
            if (!live) return
            if (next.revision !== head.revision) {
              again((n) => n + 1)
              return
            }
            if (!next.events.length) throw Error()
            events.push(...next.events)
          }
        previous.current = { ...head, events }
        setPage(previous.current)
        fail(false)
      } catch {
        if (live) fail(true)
      } finally {
        busy = false
      }
    }
    void read()
    const first = s.playing ? setTimeout(read, 3500) : undefined
    const timer = setInterval(() => {
      day(localDay())
      if (s.playing) void read()
    }, 15000)
    return () => {
      live = false
      clearInterval(timer)
      clearTimeout(first)
    }
  }, [s.historyRevision, s.playing, s.prefs.rememberLongMedia, retry, today])
  const until = page?.undoUntil || 0
  useEffect(() => {
    show(until > Date.now())
    if (until <= Date.now()) return
    const timer = setTimeout(() => show(false), until - Date.now())
    return () => clearTimeout(timer)
  }, [until])
  const data = useMemo(
    () =>
      historyIndex((page ?? empty).events, s.history, page?.positions ?? {}, s.tracks, today, page?.legacy),
    [page, s.history, s.tracks, today]
  )
  return {
    data,
    week,
    today,
    error,
    loading: !page,
    retry: () => again((n) => n + 1),
    undo: undo ? until : 0
  }
}

export function useMatches(s: State, data: HistoryIndex, search: string) {
  const source = useMemo(() => {
    if (!search.trim()) return
    const rows = new Map<string, HistoryEvent>()
    for (const e of [...data.timeline, ...data.resume]) rows.set(e.key, e)
    return [...rows.values()].map((e) => ({
      key: e.key,
      text: [
        e.title,
        e.artist,
        e.album,
        e.origin,
        e.source,
        sourceName(e.source, false),
        sourceName(e.source, true),
        e.quality,
        s.tracks[e.id] && searchFields(s.tracks[e.id])
      ]
        .filter(Boolean)
        .join('\n')
    }))
  }, [data, s.tracks, !!search.trim()])
  const [extra, update] = useState<{ query: string; rows: typeof source; keys: Set<string> }>()
  const worker = useRef<Worker | undefined>(undefined)
  const last = useRef<typeof source>(undefined)
  const sequence = useRef(0)
  useEffect(() => {
    if (!source) {
      worker.current?.terminate()
      worker.current = undefined
      last.current = undefined
      update(undefined)
      return
    }
    const seq = ++sequence.current
    const timer = setTimeout(() => {
      const w = (worker.current ??= new Worker(
        new URL('../library/musicSearch.worker.ts', import.meta.url),
        { type: 'module' }
      ))
      w.onmessage = ({ data }) => {
        if (seq === sequence.current && seq === data.seq)
          update({
            query: search,
            rows: source,
            keys: new Set(data.hits.map((i: number) => source[i].key))
          })
      }
      w.postMessage({
        seq,
        query: search,
        rows: source === last.current ? undefined : source.map((r) => r.text)
      })
      last.current = source
    }, 100)
    return () => {
      clearTimeout(timer)
      sequence.current++
    }
  }, [search, source])
  useEffect(() => () => worker.current?.terminate(), [])
  return useMemo(() => {
    if (!source) return
    const keys = new Set(extra?.query === search && extra.rows === source ? extra.keys : [])
    const terms = musicTerms(search)
    for (const r of source) if (matchesWords(cleanMusicText(r.text), terms)) keys.add(r.key)
    return keys
  }, [source, extra, search])
}

import { useEffect, useMemo, useRef, useState } from 'react'
import type { State } from '../../../../shared/model'
import { channels } from '../../../../shared/sources'
import { localDay } from '../../../../core/listeningRange'
import { createHistoryIndex, historyView } from '../../../../core/historyView'
import { readHistoryPages, type HistorySnapshot } from '../../../../core/historyPages'
import { api } from '../../audio/audio'

const empty = createHistoryIndex(localDay()).finish()
// A trip to a report may reuse the previous pages after verifying the head.
// A weak reference lets the browser reclaim the index as soon as the page closes.
let cache: WeakRef<HistorySnapshot> | undefined
export function sourceName(id: string, en: boolean) {
  if (!id || id === 'local') return en ? 'Local' : '本地'
  return !en && Object.hasOwn(channels, id) ? channels[id as keyof typeof channels] : id
}

export function useHistory(s: State, restoring: boolean) {
  const [page, setPage] = useState<HistorySnapshot>()
  const [progress, notify] = useState<{ done: number; total: number }>()
  const [week, weekly] = useState<{ days: number[]; ms: number; count: number }>()
  const [error, fail] = useState(false),
    [retry, again] = useState(0)
  const [today, day] = useState(localDay)
  const [undo, show] = useState(false)
  const previous = useRef<HistorySnapshot | undefined>(undefined)
  const restore = useRef(restoring)
  useEffect(() => {
    let live = true,
      busy = false
    async function read() {
      if (busy) return
      busy = true
      try {
        const prev = previous.current ?? cache?.deref()
        const reading = readHistoryPages({
          read: async (offset) => JSON.parse(await api.historyPageText(offset)),
          today,
          previous: prev,
          cancelled: () => !live,
          preview:
            previous.current || restore.current
              ? undefined
              : (first) => {
                  setPage(first)
                  notify({ done: first.index.events.length, total: first.head.total })
                  fail(false)
                },
          progress: (done, total) => {
            if (!previous.current) notify({ done, total })
          }
        })
        void api
          .listeningReport({ kind: 'custom', day: today - 6, end: today })
          .then((r) => {
            if (live) weekly({ days: r.daily, ms: r.ms, count: r.count })
          })
          .catch(() => {
            if (live) weekly(undefined)
          })
        const result = await reading
        if (!live) return
        if (!result) {
          again((n) => n + 1)
          return
        }
        previous.current = result
        cache = new WeakRef(result)
        setPage(result)
        notify(undefined)
        fail(false)
      } catch {
        if (live) {
          fail(true)
          notify(undefined)
        }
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
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [s.historyRevision, s.playing, s.prefs.rememberLongMedia, retry, today])
  const until = page?.head.undoUntil || 0
  useEffect(() => {
    show(until > Date.now())
    if (until <= Date.now()) return
    const timer = setTimeout(() => show(false), until - Date.now())
    return () => clearTimeout(timer)
  }, [until])
  const partial = !!progress
  const data = useMemo(
    () =>
      historyView(
        page?.index ?? empty,
        s.history,
        page?.head.positions ?? {},
        s.tracks,
        page?.head.legacy,
        partial || !page
      ),
    [page, s.history, s.tracks, partial]
  )
  return {
    data,
    week,
    today,
    error,
    progress,
    pageRevision: page?.head.revision,
    tailRevision: page?.head.tailRevision,
    loading: !page && !error,
    retry: () => {
      setPage(undefined)
      fail(false)
      again((n) => n + 1)
    },
    undo: undo ? until : 0
  }
}

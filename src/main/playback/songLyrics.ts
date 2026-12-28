import type { MemoryRecords } from '../preferences/memoryRecords'
import { privateMode } from '../../shared/playHistory'
import type { State } from '../../shared/model'
import type { Local } from '../../shared/model'
import { displayLyrics } from '../work'
import { resolveLyrics } from '../../services/lyrics/songLyrics'
import { lyrics, search } from '../../services/online'
import { listener } from '../../services/integrations/sourceAccount'

export type SongLyrics = ReturnType<typeof createSongLyrics>
export function createSongLyrics({
  s,
  refresh,
  memoryRecords
}: {
  s: State
  refresh: () => void
  memoryRecords: MemoryRecords
}) {
  let lyricRequest: AbortController | undefined
  let manualLyricSession = -1
  function pin() {
    lyricRequest?.abort()
    manualLyricSession = s.session
  }
  function useTemporaryLyrics(data: Parameters<typeof displayLyrics>[2]) {
    pin()
    s.lyricLookup = s.lyricProvider = undefined
    displayLyrics(s, refresh, data)
  }
  function loadSongLyrics(t?: Local, rematching = false) {
    const { session, current: key } = s
    if (session === manualLyricSession) return
    lyricRequest?.abort()
    if (!rematching) displayLyrics(s, refresh, {})
    s.lyricLookup = s.lyricProvider = undefined
    if (!t) return
    const request = (lyricRequest = new AbortController())
    s.loadingLyrics = true
    void (async () => {
      const report: NonNullable<State['lyricLookup']> = {}
      const songLyrics = (track: Local, signal: AbortSignal) =>
        memoryRecords.lyric(
          track,
          signal,
          lyrics,
          () =>
            s.prefs.lyricMemory &&
            !privateMode(s) &&
            !s.privateTrack &&
            !!track.source &&
            !listener(track.source)
        )
      const current = () =>
        !request.signal.aborted &&
        session === s.session &&
        key === s.current &&
        session !== manualLyricSession
      const progress = (snapshot: NonNullable<State['lyricLookup']>) => {
        if (!current()) return
        s.lyricLookup = snapshot
        refresh()
      }
      const data = await resolveLyrics(
        t,
        s.prefs.onlineLyrics,
        request.signal,
        { search, lyrics: songLyrics, progress },
        s.prefs.localLyricsPriority,
        { ...s.prefs },
        report
      ).catch(() => undefined)
      if (!current()) return
      if (s.handoff && s.lines.length) {
        s.loadingLyrics = false
        refresh()
        return
      }
      s.lyricLookup = report
      s.lyricProvider = data && (data.matchedSource || (!t.path ? t.source : undefined))
      displayLyrics(
        s,
        refresh,
        data && !data.matchedSource
          ? { ...data, translation: data.translation || t.translation }
          : (data ?? {})
      )
      refresh()
    })()
  }
  // 重开解码器时保留手选歌词。仍在请求的同一曲目重新绑定新会话，避免界面一直等待旧请求。
  function reopen(track: Local | undefined) {
    if (manualLyricSession === s.session - 1) manualLyricSession = s.session
    else if (s.loadingLyrics && track) loadSongLyrics(track, true)
  }
  return {
    useTemporaryLyrics,
    loadSongLyrics,
    reopen,
    manual: (session: number) => manualLyricSession === session,
    pin,
    cancel() {
      lyricRequest?.abort()
    }
  }
}

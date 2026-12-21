import type { SceneSource } from './sceneSource'
import { isXmLive } from './ximalaya'
import { active, type State } from './model'

export const islandActions = [
  'ready',
  'expand',
  'collapse',
  'portrait',
  'focus',
  'display',
  'dock',
  'close',
  'main',
  'source',
  'online',
  'previous',
  'toggle',
  'next',
  'like',
  'mute',
  'louder',
  'quieter',
  'seek',
  'remaining'
] as const
export type IslandAction = (typeof islandActions)[number]
export type IslandLayout = {
  expanded: boolean
  portrait: boolean
  focus: boolean
  multi: boolean
  canDock: boolean
  autoHide: boolean
  docked: boolean
  windows: boolean
}
export type IslandClock = { session: number; time: number; duration: number; levels: number[] }

// No library paths, queue, user settings unrelated to playback, or provider credentials.
export function islandSnapshot(s: State) {
  const track = active(s),
    p = s.prefs
  const { session, playing, stopping, time, duration, loadingLyrics } = s
  const {
    offset,
    translation,
    romaji,
    remaining,
    videoRemaining,
    videoSeek,
    seekStep,
    language,
    reduce,
    reduceOverlays,
    followSystemMotion,
    staticLyrics,
    powerSave,
    uiFont,
    lyricFont,
    wordByWord
  } = p
  return {
    session,
    playing,
    stopping,
    time,
    duration,
    loadingLyrics,
    songSections: s.songSections,
    liveFm: isXmLive(track),
    lines: track && !track.video && !s.lyricGraphic ? s.lines : [],
    error: !!s.error,
    track: track
      ? {
          title: track.title,
          artist: track.artist,
          album: track.album,
          cover: track.cover,
          video: track.video
        }
      : undefined,
    available: !!(s.queue.length || s.lists[0]?.ids.length),
    liked: !!track && !!s.lists.find((l) => l.id === 'liked')?.ids.includes(track.id),
    volume: track?.video && p.separateVideoVolume ? p.videoVolume : p.volume,
    mute: p.mute,
    prefs: {
      offset,
      translation,
      romaji,
      remaining,
      videoRemaining,
      videoSeek,
      seekStep,
      language,
      reduce,
      reduceOverlays,
      followSystemMotion,
      staticLyrics,
      powerSave,
      uiFont,
      lyricFont,
      wordByWord,
      simulateLyrics: p.simulateLyrics
    }
  }
}
export type IslandPlayer = { id: number; name: string }
export type IslandMedia = {
  players: IslandPlayer[]
  pin: number
  player?: IslandPlayer
  online: boolean
  status: 'connecting' | 'unavailable' | 'waiting' | 'connected' | 'rejected'
  next: boolean
  previous: boolean
  seek: boolean
}
export type IslandState = ReturnType<typeof islandSnapshot> & { media?: IslandMedia; dialog?: SceneSource }
export type IslandBridge = {
  watch: (
    update: (s: IslandState) => void,
    tick: (c: IslandClock) => void,
    layout: (l: IslandLayout) => void
  ) => () => void
  act: (action: IslandAction, session?: number, time?: number) => void
}

import type { SceneSource } from './sceneSource'
import { isXmLive } from './ximalaya'
import { active, type State } from './model'
import { creditLabels } from './trackCredits'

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
  'credit',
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
export const islandSettings = [
  'revokeOnline',
  'find',
  'keep',
  'revert',
  'reset',
  'undo',
  'lock',
  'unlock',
  'remember',
  'forget',
  'retry',
  'return'
] as const
export type IslandSetting = (typeof islandSettings)[number]
export type IslandPreferences = {
  remember: boolean
  locked: boolean
  undo: boolean
  found: boolean
  back: boolean
  failed: boolean
}
// 所有触发坐标以发送窗口为原点，单位为 DIP。
export type IslandMenuAnchor = { x: number; y: number; height: number }
export type IslandLyricPatch =
  | { islandLyricOnly: boolean }
  | { islandLyricAlign: 'left' | 'center' | 'right' }
  | { islandLyricBackground: boolean }
  | { islandLyricSize: number }
export type IslandMove =
  | { kind: 'menu'; anchor?: IslandMenuAnchor; pointer?: boolean }
  | { kind: 'lyrics'; patch: IslandLyricPatch }
  | {
      kind:
        | 'dismiss'
        | 'follow'
        | 'pin'
        | 'dock'
        | 'lock'
        | 'reset'
        | 'find'
        | 'keep'
        | 'revert'
        | 'undo'
        | 'return'
        | 'retry'
        | 'main'
        | 'musicAccounts'
    }
  | { kind: 'start'; id: number; x: number; y: number; touch: boolean }
  | { kind: 'drag' | 'end'; id: number; x: number; y: number; alt: boolean }
  | { kind: 'cancel' | 'confirm'; id: number }
  | { kind: 'step'; id: number; x: number; y: number }
  | { kind: 'move'; target: 'strip' | 'card' }
  | { kind: 'preset' | 'display'; index: number }
export type IslandLayout = IslandPreferences & {
  menu?: 'strip' | 'card'
  menuAbove?: boolean
  menuPointer?: boolean
  positionOpen?: boolean
  pinned: boolean
  managed: boolean
  pendingDock: boolean
  displays: { id: number; primary: boolean; current: boolean }[]
  preset: number
  keyboard?: number
  moving?: number
  preview?: string
  notice?: string
  announcement?: string
  expanded: boolean
  portrait: boolean
  focus: boolean
  multi: boolean
  canDock: boolean
  autoHide: boolean
  docked: boolean
  windows: boolean
}
export type IslandClock = { session: number; time: number; duration: number; levels: number[]; spectrumFrameId?: number }

// 排除曲库路径、队列、无关偏好及来源凭据。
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
    wordByWord,
    islandLyricOnly,
    islandLyricAlign,
    islandLyricBackground,
    islandLyricSize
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
          by: creditLabels(track),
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
      islandWheelVolume: p.islandWheelVolume && p.miniVolumeStep > 0,
      islandFocusHideMs: p.islandFocusHideMs,
      tooltipDelay: p.tooltipDelay,
      cardMaterial: p.cardMaterial,
      cardTint: p.cardTint,
      offset,
      translation,
      romaji,
      remaining,
      videoRemaining,
      videoSeek,
      seekStep,
      language,
      corners: p.corners,
      reduce,
      reduceOverlays,
      followSystemMotion,
      staticLyrics,
      powerSave,
      uiFont,
      lyricFont,
      wordByWord,
      islandLyricOnly,
      islandLyricAlign,
      islandLyricBackground: islandLyricBackground !== false,
      islandLyricSize,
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
export type IslandState = ReturnType<typeof islandSnapshot> & {
  media?: IslandMedia
  dialog?: SceneSource
  menuColors?: Pick<SceneSource, 'base' | 'fg' | 'accent'>
}
export type IslandBridge = {
  watch: (
    update: (s: IslandState) => void,
    tick: (c: IslandClock) => void,
    layout: (l: IslandLayout) => void
  ) => () => void
  act: (action: IslandAction | 'position', session?: number | IslandMove, time?: number) => void
}

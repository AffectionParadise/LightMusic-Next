import type { Prefs } from './model'

// The regular reader keeps its original preference keys. Only the inspector
// draft uses the same envelope as a visualizer, never the Folia profile store.
export const regularLabels = {
  lyricAlign: ['歌词对齐', 'Lyric alignment'],
  fontSize: ['歌词字号', 'Font size'],
  lyricReadingFirst: ['罗马音优先显示', 'Larger romanization'],
  lyricHideOriginal: ['有译文或罗马音时隐藏原文', 'Hide original when a translation or reading is shown'],
  follow: ['恢复跟随', 'Follow delay']
} as const

export type RegularLyrics = Pick<Prefs, keyof typeof regularLabels>

export function regularSettings(p: RegularLyrics) {
  const { lyricAlign, fontSize, lyricReadingFirst, lyricHideOriginal, follow } = p
  return { lyricAlign, fontSize, lyricReadingFirst, lyricHideOriginal, follow }
}

// Rebuild from a fixed allowlist before passing any frame data to settings.
export function readRegularDraft(raw: unknown) {
  if (!raw || typeof raw !== 'object' || !('tuning' in raw)) return
  const value = raw.tuning
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const p = value as RegularLyrics
  if (!['left', 'center', 'right'].includes(p.lyricAlign) ||
    !Number.isFinite(p.fontSize) || p.fontSize < 16 || p.fontSize > 52 ||
    !Number.isFinite(p.follow) || p.follow < 0 || p.follow > 30 ||
    typeof p.lyricReadingFirst !== 'boolean' || typeof p.lyricHideOriginal !== 'boolean') return
  return { tuning: regularSettings(p) }
}

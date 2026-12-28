import type { Theme } from '../core/theme'
import { scenePicture, type Scene } from './appearance'
import type { State } from './model'

// 辅助窗口仅接收解析后的场景，禁止发送完整曲库或主题目录。
export function sceneSource(s: State, theme: Theme, scene: Scene, cover?: string) {
  const settings = scenePicture(s, scene)
  if (!s.prefs.readable) settings.adaptive = false
  if (
    scene === 'dialog' &&
    (s.prefs.reduce || s.prefs.reduceBackground || s.prefs.reduceOverlays || s.prefs.powerSave)
  )
    settings.fade = 0
  const fallback = theme.image ? 'light://theme/' + theme.image : ''
  const custom = settings.source === 'custom' && (settings.image || s.wallpaper)
  const url = custom ? 'light://theme/' + custom : (settings.source === 'cover' && cover) || fallback
  return {
    settings,
    url,
    fallback,
    base: theme.background,
    fg: theme.colors.textPrimary,
    accent: theme.colors.accent,
    imagePosition: theme.imagePosition || '50% 50%'
  }
}

export type SceneSource = ReturnType<typeof sceneSource>

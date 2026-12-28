import type { PreferencePage } from '../../../../shared/settingsDefaults'
import { type ReactNode } from 'react'

// 导航顺序或语言改变时保留页面身份。
export const settingsPages = {
  appearance: ['appearanceSettings', '外观', 'Appearance'],
  lyrics: ['lyricSettings', '歌词', 'Lyrics'],
  themes: ['themeSettings', '主题与配色', 'Themes'],
  mini: ['miniSettings', '迷你模式', 'Mini player'],
  desktop: ['desktopSettings', '桌面', 'Desktop'],
  graphics: ['motionSettings', '动画与性能', 'Motion & performance'],
  playback: ['playbackSettings', '播放控制', 'Playback'],
  output: ['outputSettings', '音频输出', 'Audio output'],
  local: ['librarySettings', '本地曲库', 'Local library'],
  sources: ['sourceSettings', '音源', 'Sources'],
  search: ['searchSettings', '搜索与推荐', 'Search'],
  downloads: ['downloadSettings', '下载', 'Downloads'],
  general: ['generalSettings', '常规', 'General'],
  shortcuts: ['shortcutsSettings', '快捷键', 'Shortcuts'],
  network: ['networkSettings', '网络连接', 'Network'],
  connections: ['connectionsSettings', '连接与集成', 'Connections'],
  storage: ['storageSettings', '存储与备份', 'Storage & backup'],
  about: ['aboutApp', '关于', 'About'],
  engine: ['engineSettings', '播放引擎', 'Engine'],
  developer: ['developerSettings', '开发者', 'Developer']
} as const satisfies Record<PreferencePage | 'engine' | 'connections', readonly [string, string, string]>
export type SettingsTab = keyof typeof settingsPages
export const tabs = Object.keys(settingsPages) as SettingsTab[]
export const groups: Partial<Record<SettingsTab, [string, string]>> = {
  appearance: ['界面', 'Interface'],
  playback: ['音乐', 'Music'],
  general: ['应用', 'Application'],
  engine: ['高级', 'Advanced']
}
export type SearchItem = { label: string; pref?: string; aliases?: string; activate?: () => void }
export type SettingSection = {
  title: string
  keywords: string
  body: ReactNode
  entries?: (string | SearchItem)[]
}
export type SectionRequest =
  { target: 'movie' } |
  { index: number; word?: string }
  | { pref: string; focus?: boolean; align?: 'section' | 'row' }
export type Props = {
  lesson?: ReactNode
  pageAction: ReactNode
  initialQuery?: string
  pages: Record<SettingsTab, SettingSection[]>
  sectionRequest: { current: SectionRequest | undefined }
  tab: SettingsTab
  changeTab: (value: SettingsTab) => void
  reduce: boolean
  reduceOverlays: boolean
  en: boolean
}

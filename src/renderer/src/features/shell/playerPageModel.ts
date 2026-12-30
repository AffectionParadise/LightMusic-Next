import { supportsFolia } from '../../../../shared/folia'

type PlayerView = {
  full: boolean
  video: boolean
  browse: boolean
  graphic: boolean
  style: string
  immersiveCover: boolean
  showLyrics: boolean
  narrow: boolean
  shortPlayer: boolean
}

// 标题栏、快捷键、背景和主进程的透明窗口判定必须对应同一个播放页面。
export function playerPageLayout(view: PlayerView) {
  const { full, video, browse, graphic, style, immersiveCover, showLyrics, narrow, shortPlayer } = view
  const watching = full && video
  const picking = full && !video && browse
  const playerPage = full && !video && !picking
  const animated = playerPage && !graphic && supportsFolia(style)
  const musicPage = playerPage && !animated
  const immersiveLayout = musicPage && immersiveCover
  const switchable = immersiveLayout && narrow
  const immersive = immersiveLayout && !(switchable && showLyrics)
  // 方形封面、信息和控件共用一列。沉浸式封面位于控件下层，无需额外高度。
  const sidebar = musicPage && ((!narrow && !shortPlayer) || immersive)
  return { watching, picking, playerPage, animated, musicPage, switchable, immersive, sidebar }
}

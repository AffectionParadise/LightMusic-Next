// 播放控件显示整数百分比，连续按键与滑块共用步进刻度，含降至静音的最后一步。
export function stepVolume(volume: number, points: number) {
  return Math.max(0, Math.min(100, Math.round(volume * 100) + points)) / 100
}

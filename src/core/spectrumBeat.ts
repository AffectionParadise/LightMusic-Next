import type { FoliaFeatures } from '../shared/foliaAnalysis'

// 时间统一为媒体秒，不叠加歌词偏移。定位后直接查找最近一拍。
export function beatOnset(
  beats: readonly number[],
  time: number,
  coverage?: FoliaFeatures['coverage'],
  cursor?: { index: number }
) {
  if (!Number.isFinite(time) || time < 0 || !beats.length) return
  let i = cursor?.index ?? -1
  if (i < 0 || i >= beats.length || beats[i] > time || beats[i + 1] <= time) {
    let low = 0
    let high = beats.length
    while (low < high) {
      const mid = (low + high) >>> 1
      if (beats[mid] <= time) low = mid + 1
      else high = mid
    }
    i = low - 1
    if (cursor) cursor.index = i
  }
  // 智能混音可能只分析了首尾两段。不能把前一段的包络带入缺口或下一区间。
  const at = beats[i]
  if (coverage && !coverage.some(([start, end]) => start <= time && time < end && (i < 0 || at >= start))) return
  if (i < 0) return 0
  if (!Number.isFinite(at) || at < 0 || at > time) return
  return Math.max(0, 1 - (time - at) / 0.22)
}

// 只给已有低频增加有限权重，最大增幅为量程的 8%。静音和饱和处均保持原值。
export function weightedBass(bass: number, onset = 0) {
  if (!Number.isFinite(onset) || onset <= 0) return bass
  return bass + 0.32 * bass * (1 - bass) * Math.min(1, onset)
}

// 正值表示歌词提前。只保留歌曲和歌词时间轴的摘要，不存路径、文本或音频。
export type LyricCalibration = Record<string, number>
const capacity = 256

export function validLyricCalibration(value: unknown): value is LyricCalibration {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const entries = Object.entries(value)
  return entries.length <= capacity && entries.every(([key, ms]) =>
    /^[0-9a-f]{8}-[0-9a-f]{8}$/.test(key) && Number.isInteger(ms) && ms !== 0 && Math.abs(ms) <= 60_000)
}

export function applyCalibration(saved: LyricCalibration, changes: LyricCalibration) {
  const result = { ...saved }
  for (const [key, ms] of Object.entries(changes)) {
    delete result[key]
    if (ms) result[key] = ms
  }
  return Object.fromEntries(Object.entries(result).slice(-capacity))
}

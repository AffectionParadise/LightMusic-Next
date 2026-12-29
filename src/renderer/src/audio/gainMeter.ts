// 仅用于当前会话，跳转后不保留曲名和旧报告。
const listeners = new Set<() => void>()
let reading: { db: number; seconds: number } | undefined
export const gainMeter = {
  get: () => reading,
  subscribe(update: () => void) {
    listeners.add(update)
    return () => { listeners.delete(update) }
  },
  publish(next?: typeof reading) {
    if (next === reading) return
    reading = next
    listeners.forEach(update => update())
  }
}

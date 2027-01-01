// 这里只保存下次操作用的选择，不保存倒计时、当前设备的协商结果或单曲进度。
export const listeningOptions = {
  volumeStepPercent: 5,
  longMediaMinutes: 10,
  failedSkipSeconds: 2,
  resumeRewindSeconds: 0,
  previousBehavior: 'previous' as 'previous' | 'restart',
  queueInitialTab: 'auto' as 'auto' | 'all' | 'plan' | 'played',
  historyRepeatMinutes: 30,
  wallDensity: 'standard' as 'compact' | 'standard' | 'spacious',
  audioIdleMs: 2600,
  outputPriority: 'rate' as 'rate' | 'depth',
  sleepDefaultMinutes: 30,
  practiceDefaultBeats: 4,
  practiceDefaultBpm: 100
}

export const repeatIntervals = [5, 15, 30] as const
export const practiceMeters = [2, 3, 4, 6, 8] as const

export function validListeningOption(key: string, value: unknown): boolean {
  if (!Object.hasOwn(listeningOptions, key)) return true
  const integer = (min: number, max: number) =>
    typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
  const member = (values: readonly unknown[]) => values.includes(value)
  switch (key) {
    case 'volumeStepPercent': return integer(1, 10)
    case 'longMediaMinutes': return member([5, 10, 20, 30, 60])
    case 'failedSkipSeconds': return member([1, 2, 3, 5])
    case 'resumeRewindSeconds': return member([0, 3, 5, 10, 15])
    case 'previousBehavior': return member(['previous', 'restart'])
    case 'queueInitialTab': return member(['auto', 'all', 'plan', 'played'])
    case 'historyRepeatMinutes': return member(repeatIntervals)
    case 'wallDensity': return member(['compact', 'standard', 'spacious'])
    case 'audioIdleMs': return member([1500, 2600, 5000])
    case 'outputPriority': return member(['rate', 'depth'])
    case 'sleepDefaultMinutes': return integer(1, 1440)
    case 'practiceDefaultBeats': return member(practiceMeters)
    case 'practiceDefaultBpm': return integer(20, 300)
    default: return false
  }
}

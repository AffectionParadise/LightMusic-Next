import type { Word } from '../shared/lyricLine'

// 重叠时沿用本音节原定的扫动速度，下一音节起唱便补齐当前文字。零时长标点立即点亮。
export function syllableProgress(word: Pick<Word, 'startTime' | 'endTime'>, time: number, nextStart = Infinity) {
  if (time < word.startTime) return 0
  if (time >= word.endTime || time >= nextStart) return 1
  return (time - word.startTime) / (word.endTime - word.startTime)
}

import type { Line } from './lyrics'
import { currentLine } from './lyrics'

// 只在时间组边界查找。早入的伴唱、已结束的短句都不能改变下一组主唱的位置。
export function nextPhrase(lines: Line[], time: number) {
  let start = currentLine(lines, time) + 1
  while (start < lines.length) {
    const cue = lines[start]
    if (cue.kind !== 'instrumental' && cue.text.trim() && !/^[男女合][:：]$/u.test(cue.text)) break
    start++
  }
  let end = start
  while (end < lines.length && lines[end].time === lines[start].time) end++
  return { start, end, time: lines[start]?.time ?? Infinity }
}

// 以真实播放间隔为上限，优先收回逐行延迟，快速乐句才压缩弹簧本身。
export function phraseTiming(duration: number, gap: number, rate: number, stagger: number, hold = 0) {
  const available = gap > 0 ? Math.floor(800 * gap / Math.max(0.1, rate)) : Infinity
  const span = Math.min(duration, available)
  const tail = Math.max(0, available - span)
  return { duration: span, stagger: Math.min(stagger, tail / 4), hold: Math.min(hold, tail) }
}

export function fadeLimits(height: number, top: number, bottom: number, guard: number) {
  return {
    top: Math.min(height, Math.max(0, Math.floor(top - guard))),
    bottom: Math.min(height, Math.max(0, Math.floor(height - bottom - guard)))
  }
}

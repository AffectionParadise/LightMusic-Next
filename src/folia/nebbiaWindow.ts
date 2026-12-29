// 只有很长的歌词才分段。左右预留排版上下文，当前时间跨过整段才重排，
// 不能每走一行就重新计算字符笔画、碰撞和雨滴。时间与上游统一使用秒。
export function nebbiaWindow<T extends { startTime: number }>(lines: T[], time: number) {
  if (lines.length <= 256)
    return { lines, offset: 0, start: -Infinity, end: Infinity, tail: true }
  let lo = 0
  let hi = lines.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (lines[mid].startTime <= time) lo = mid + 1
    else hi = mid
  }
  const block = 64
  const anchor = Math.floor(Math.max(0, lo - 1) / block) * block
  const offset = Math.max(0, anchor - 24)
  const stop = anchor + block + 24
  return {
    lines: lines.slice(offset, stop),
    offset,
    start: anchor ? lines[anchor].startTime : -Infinity,
    end: lines[anchor + block]?.startTime ?? Infinity,
    tail: stop >= lines.length
  }
}

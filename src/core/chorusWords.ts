import type { LyricPlan, Range } from './chorusLyrics'
import type { SongSection } from '../shared/songSections'
import type { Frame } from './chorus'

type Rows = LyricPlan['rows']

// 两段逐字演唱时长相近、首段后确有间隔时，还须有共同延长句或独立末行。
export function sungRelease(rows: Rows, pair: Pick<SongSection, 'end'>[]) {
  const [a, b] = pair.map((p) => rows.findIndex((l) => l.timed && Math.abs(l.sungUntil - p.end!) < 0.03))
  if (a < 1 || b <= a || !rows[a + 1] || rows[a + 1].start - rows[a].sungUntil < 5) return false
  const span = (i: number) => rows[i].sungUntil - rows[i].start
  const isolated = (i: number) => rows[i].start - rows[i - 1].sungUntil > 1
  return (
    Math.abs(span(a) - span(b)) < 2 &&
    ((span(a) > 6 && rows[a].text === rows[b].text) || (isolated(a) && isolated(b)))
  )
}

// 鼓型变化可使最优时间偏移整行。仅在邻行或停顿能消除歧义时，才用独立人声的一致性约束定位。
export function confirmWords(
  frames: (Frame | undefined)[],
  rows: Rows,
  parts: SongSection[],
  anchors: SongSection[],
  guess: Range
) {
  const [a, b] = parts
  if (!a?.end || !b?.end) return guess
  const [x, y] = anchors
  let { start, end } = guess
  const near = (t: number, q: number) => Math.abs(t - q) < 0.03
  const row = (time: number) => rows.findIndex((l) => near(l.start, time))
  const line = row(a.start),
    other = row(b.start)
  if (a.start - start > 1.5 && line > 0 && other > 0) {
    const l = rows[line],
      r = rows[other],
      p = rows[line - 1],
      q = rows[other - 1]
    const different = p.text !== q.text && Math.min(l.start - p.sungUntil, r.start - q.sungUntil) > 0.3
    const hook =
      parts.length >= 3 &&
      rows.slice(0, 2).some((t) => t.text === l.text && t.start < 6) &&
      rows.filter((t) => t.text === l.text && t.start >= a.start && t.start < a.end!).length >= 2
    if (
      l.timed &&
      r.timed &&
      l.text === r.text &&
      Math.max(l.start - p.start, r.start - q.start) < 4.5 &&
      (different || hook)
    )
      start = a.start
  }
  if (!x?.end || !y?.end) return { start, end }
  const last = rows.findIndex((l) => near(l.sungUntil, a.end!))
  if (last < 0) return { start, end }
  const tail = rows[last],
    next = rows[last + 1]
  const lift = (t: number) => {
    const k = Math.round(2 * t)
    let total = 0
    for (let i = 0; i < 6; i++) total += (frames[k + i]?.energy ?? NaN) - (frames[k + i - 6]?.energy ?? NaN)
    return total / 6
  }
  if (tail.timed) {
    // 行与逐字计时混用后接长间隔时，末句可能超出另一段的实际收音点。
    if (
      Math.abs(x.start - a.start) < 1 &&
      Math.abs(y.start - b.start) > 12 &&
      a.end > x.end + 1 &&
      a.end < x.end + 2.5 &&
      last > 0 &&
      !rows[last - 1].timed &&
      next &&
      next.start - a.end > 10 &&
      lift(a.end + 2) < -6
    )
      end = x.end
    // 持续音可在实际收音前变弱，须逐字时间与两个独立声学边缘吻合。
    if (
      a.end - end > 1.5 &&
      Math.abs(x.end - a.end) < 1 &&
      Math.abs(y.end - b.end) < 1 &&
      a.end - tail.start > 5 &&
      rows.some(
        (l) => l.timed && l.text === tail.text && near(l.sungUntil, b.end!) && l.sungUntil - l.start > 5
      )
    )
      end = a.end
    // 歌词在重拍落下或短促重复感叹处结束。
    if (end > a.end && Math.abs(a.end - x.start) < 1 && Math.abs(b.end - y.start) < 1 && lift(a.end) > 4)
      end = a.end
    if (
      end > a.end + 1.5 &&
      tail.text === rows[last - 1]?.text &&
      tail.sungUntil - tail.start < 2 &&
      (!next || next.start - tail.sungUntil > 4)
    )
      end = a.end
  } else if (
    next &&
    near(next.start, a.end) &&
    Math.abs(a.start - x.start) < 5 &&
    x.end - a.end > 2.5 &&
    x.end - a.end < 6
  ) {
    // 末次应答可能只占长行计时的开头，其余为后续间奏。
    if (!next.timed && next.sungUntil - x.end > 6 && lift(x.end) < -2.5 && parts.length === 2) end = x.end
    // 相同前缀后接不同末词，延长前用两个收音点核对词界。
    if (
      next.timed &&
      Math.abs(next.sungUntil - x.end) < 1 &&
      rows.some((l) => l.timed && near(l.start, b.end!) && Math.abs(l.sungUntil - y.end!) < 1)
    )
      end = Math.max(x.end, next.sungUntil)
  }
  return { start, end }
}

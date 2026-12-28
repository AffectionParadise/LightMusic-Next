import { recoveredAttack, repeatedRelease } from './chorusReleases'
import { cadence } from './chorusCadence'
import { confirmWords } from './chorusWords'
import type { Frame } from './chorus'
import type { SongSection } from '../shared/songSections'
import { type Rows, localGrid, estimate, coefficients, maxShift } from './chorusGrid'
export { localGrid, weightsFor } from './chorusGrid'

// 直接再现时首段衰减而第二段仍可能很响，沿持续渐弱追至首个低谷，跳过两段同时出现的瞬时下降。
function releaseTail(frames: (Frame | undefined)[], parts: SongSection[]) {
  const [a, b] = parts
  if (
    !a?.end ||
    !b?.end ||
    a.end - a.start < 24 ||
    Math.abs(a.end - a.start - b.end + b.start) > 1 ||
    b.start - a.end < 10
  )
    return
  const k = Math.round(2 * a.end),
    l = Math.round(2 * b.end)
  const mean = (k: number, n = 3) => {
    let v = 0
    for (let i = 0; i < n; i++) v += frames[k + i]?.energy ?? NaN
    return v / n
  }
  const first = mean(k - 6, 6),
    next = mean(l - 6, 6)
  if (!(
    Math.abs(first - next) < 3 &&
    mean(k) > first - 2 &&
    mean(l + 4, 6) > next - 2 &&
    mean(k + 4, 4) < mean(k) - 2
  ))
    return
  const middle = mean(k + 3)
  if (
    mean(k) < first &&
    mean(k) > first - 1.5 &&
    middle < first - 3 &&
    middle > first - 7 &&
    mean(k + 6) < middle - 2 &&
    mean(k + 9) < first - 8
  ) {
    let valley = k + 6
    for (let i = k + 7; i <= k + 10; i++) if (mean(i, 1) < mean(valley, 1)) valley = i
    if (mean(valley + 2, 2) > mean(valley, 1) + 2 && mean(valley, 1) > first - 14) return valley / 2
  }
  if (mean(k, 2) > first - 1.5 && mean(k, 2) - mean(k + 2, 2) > 1) return (k + 1) / 2
}
// 两段带时间的人声结束后伴奏同步骤停，不能据此把词尾延长到骤停处。
function pairedStop(frames: (Frame | undefined)[], pair: SongSection[], rows: Rows) {
  const ends = pair.map((p) => p.end!)
  if (!ends.every((t) => rows.some((l) => l.timed && Math.abs(l.sungUntil - t) < 0.03))) return false
  return [1, 2, 3].some((j) =>
    ends.every((t) => {
      const i = Math.round(2 * t) + j
      const before = frames[i - 1],
        after = frames[i]
      return before && after && before.energy - after.energy > 8
    })
  )
}

// 长开场副歌的强拍和末重音可深入乐句数帧。独立求得的两个低谷若包围完整起伏则保留。
function bracketedPickup(frames: (Frame | undefined)[], part: SongSection) {
  if (!part.end || part.end - part.start < 34 || part.start > frames.length * 0.1) return false
  const a = Math.round(part.start * 2),
    b = Math.round(part.end * 2) - 1
  const db = (i: number) => frames[i]?.energy ?? NaN
  const quiet = (k: number) => db(k) < Math.min(db(k - 1), db(k + 1)) && db(k + 1) - db(k) > 3
  return quiet(a) && quiet(b) && db(a + 4) - db(a) > 8 && db(b - 5) - db(b) > 6
}

// 两段稳定音量之间配对的阶跃可精确定位边界，避免把清晰切点舍入邻帧。
function steppedEdge(frames: (Frame | undefined)[], pair: SongSection[], edge: 'start' | 'end') {
  for (let j = -2; j <= 2; j++) {
    if (
      pair.every((p) => {
        const k = Math.round(2 * p[edge]!) + j
        const db = (i: number) => frames[k + i]?.energy ?? NaN
        return (
          (edge === 'end' ? 1 : -1) * (db(-1) - db(0)) >= 5 &&
          Math.abs(db(-2) - db(-1)) < 0.1 &&
          Math.abs(db(0) - db(1)) < 0.1
        )
      })
    )
      return (Math.round(2 * pair[0][edge]!) + j) / 2
  }
}

// 另一段瞬间掉音不足以延长首段，保留短校正窗。
function dropout(frames: (Frame | undefined)[], end: number) {
  const k = Math.round(2 * end)
  for (let i = k + 1; i <= k + 10; i++) {
    const low = frames[i]?.energy
    if (
      low !== undefined &&
      Math.min(frames[i - 1]?.energy ?? low, frames[i + 1]?.energy ?? low) - low > 14
    )
      return true
  }
  return false
}

// 编曲分离时换气后可能接轻声应答，须再现段回落、首段重新起音且该音后高次谐波消失。
function detachedAnswer(frames: (Frame | undefined)[], anchors: SongSection[]) {
  const [a, b] = anchors
  if (
    !a?.end ||
    !b?.end ||
    a.end - a.start < 30 ||
    b.start - a.end < 12 ||
    a.start < frames.length * 0.1 ||
    a.start > frames.length * 0.22
  )
    return
  const db = (i: number) => frames[i]?.energy ?? NaN
  const mean = (i: number, n: number) => {
    let total = 0
    for (let j = 0; j < n; j++) total += db(i + j)
    return total / n
  }
  const high = (k: number) => {
    const x = frames[k]?.shape
    if (!x || x.length < 3) return NaN
    let total = 0
    for (let j = Math.ceil((x.length * 2) / 3); j < x.length; j++) total += x[j]
    return total / Math.floor(x.length / 3)
  }
  const exit = Math.round(a.end * 2),
    other = Math.round(b.end * 2)
  if (!(
    mean(other - 6, 6) - mean(other + 2, 6) > 6 &&
    mean(exit - 6, 4) - mean(exit - 1, 2) > 4 &&
    mean(exit + 1, 6) - mean(exit - 1, 2) > 4
  ))
    return
  const i = Math.round(a.start * 2),
    j = Math.round(b.start * 2)
  // 保留正常弱起，两段都换气并接持续首音才裁剪。
  let head = 0
  for (let k = 4; k <= 10; k++) {
    if (
      db(i + k) - db(i + k - 1) > 4 &&
      mean(i + k, 4) > db(i + k - 1) + 4 &&
      db(j + k - 1) < Math.min(db(j + k - 2), db(j + k)) &&
      mean(j + k, 4) > db(j + k - 1)
    ) {
      head = i + k
      break
    }
  }
  if (!head) return
  for (let k = exit + 6; k <= exit + 14; k++) {
    const prior = (high(k - 3) + high(k - 2) + high(k - 1)) / 3
    const after = (high(k) + high(k + 1) + high(k + 2)) / 3
    // 避免单帧低谷后音色变化把边界推入持续音一帧。
    const quiet = mean(k - 6, 4) - Math.max(db(k - 2), db(k - 1)) > 3
    if (prior > after + 0.14 && quiet && mean(k, 6) < mean(exit + 1, 6) - 2)
      return { start: head / 2, end: k / 2 }
  }
}

// 在副本上校正显示，避免影响段落配对或在歌词更新时累积偏移。
export function refineTimes(
  frames: (Frame | undefined)[],
  parts: SongSection[],
  rows?: Rows,
  anchors = parts,
  timed: SongSection[] = []
) {
  if (parts.length < 2) return parts
  const answer = detachedAnswer(frames, anchors)
  return parts.map((part, i) => {
    if (
      !i &&
      answer &&
      part.end &&
      Math.abs(part.start - anchors[0].start) < 1 &&
      Math.abs(part.end - anchors[0].end!) < 1 &&
      answer.end <= parts[1].start
    ) {
      return { ...part, ...answer }
    }
    if (
      !part.end ||
      (part.start === anchors[i]?.start && part.end === anchors[i]?.end && bracketedPickup(frames, part))
    )
      return part
    const other = parts[i === 0 ? 1 : 0]
    const pair = [part, other]
    const index = rows ? 2 : 0
    const attack = localGrid(frames, pair, false, rows)
    let start = estimate(attack, coefficients[index], pair, rows)
    if (attack && !rows) {
      if (!i) start = recoveredAttack(frames, parts, start) ?? start
      start = steppedEdge(frames, pair, 'start') ?? start
    }
    // 多个独立短段无法与较长音频配对对齐时，保留歌词提示点。
    if (
      rows &&
      parts.length >= 4 &&
      anchors.length === 2 &&
      Math.abs(start - part.start) <= 0.5 &&
      anchors.every((r) => Math.abs(r.start - part.start) > 5) &&
      rows.some((l) => Math.abs(l.start - part.start) < 0.03)
    )
      start = part.start

    const releaseGrid = localGrid(frames, pair, true, rows)
    let end = estimate(releaseGrid, coefficients[index + 1], pair, rows, true)
    if (
      i === 0 &&
      anchors[0]?.end &&
      Math.abs(anchors[0].start - part.start) < 2 &&
      Math.abs(anchors[0].end - part.end) < 3
    ) {
      const tail = releaseTail(frames, anchors)
      // 逐字时间已含短收尾，仅在无新行插入时延至末词后的淡出。
      if (tail && (!rows || tail > part.end)) {
        const next = rows?.find((l) => l.start >= part.end! && l.start < tail)
        end = next ? Math.min(end, next.start) : Math.max(end, tail)
      }
    }
    if (releaseGrid && !rows && other.end) {
      if (end > part.end + 1.5 && dropout(frames, other.end)) end = part.end + 1.5
      if (!i) end = repeatedRelease(frames, parts) ?? end
      end = steppedEdge(frames, pair, 'end') ?? end
    }
    if (rows && end > part.end && pairedStop(frames, pair, rows)) end = part.end
    if (rows && i === 0) {
      const confirmed = confirmWords(frames, rows, parts, anchors, { start, end })
      const revised = cadence(frames, rows, parts, anchors, timed, confirmed)
      start = revised.start
      end = revised.end
    }
    // 保留相邻重复段及共有歌词边界。
    const previous = parts[i - 1]?.end
    const safeStart =
      previous !== undefined && (part.start - previous <= 3 || start - previous < maxShift + 1.5)
        ? part.start
        : start
    const next = parts[i + 1]
    const safeEnd = next && (next.start - part.end <= 3 || next.start - end < 1.5) ? part.end : end

    if (safeEnd - safeStart < 12 || (part.start === safeStart && part.end === safeEnd)) return part
    return {
      ...part,
      start: safeStart,
      end: safeEnd,
      estimate: rows ? ('combined' as const) : part.estimate
    }
  })
}

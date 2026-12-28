import type { LyricPlan, Range } from './chorusLyrics'
import type { SongSection } from '../shared/songSections'

export { vocalEdges } from './vocalEdges'

// 按行计时会把长间奏划给上一行。优先取另一段的演唱时长，缺失时取录音的实际收音点。
function alignTails({ rows, duration }: LyricPlan, heard: SongSection[], chosen: Range[]) {
  const [a, b] = heard
  const other = chosen.findIndex((r, i) => i > 0 && Math.abs(r.start - b.start) <= 1.5)
  if (other < 1 || Math.abs(chosen[0].start - a.start) > 1.5) return
  const first = rows.find((l) => l.start === chosen[0].start)
  if (!first) return
  const near = (t: number, v: number) => Math.abs(t - v) <= 1.5
  const cut = rows.findIndex(
    (l, i) =>
      i > 0 &&
      near(l.start, a.end!) &&
      near(rows[i - 1].sungUntil, a.end!) &&
      rows[i - 1].timed &&
      l.start - first.start >= 16 &&
      rows.some((r) => r.start < first.start - 8 && r.text === l.text)
  )
  const echo =
    cut > 0
      ? rows.findIndex(
          (l, i) =>
            i > 0 &&
            near(l.start, b.end!) &&
            l.text === rows[cut].text &&
            rows[i - 1].text === rows[cut - 1].text &&
            near(rows[i - 1].sungUntil, b.end!)
        )
      : -1
  if (echo > 0 && chosen[0].end > a.end! + 5 && chosen[other].end > b.end! + 5) {
    // 两段人声结束后，前奏作为尾句再现。
    return chosen.map((r, i) =>
      i === 0 || i === other ? { ...r, end: rows[(i === 0 ? cut : echo) - 1].sungUntil } : r
    )
  }
  const last = rows.find(
    (l) =>
      !l.timed &&
      l.sungUntil - l.start > 14 &&
      l.start >= first.start + 12 &&
      l.start < a.end! - 1 &&
      a.end! < l.start + 10 &&
      Math.abs(l.end - chosen[0].end) < 0.1
  )
  if (!last) return
  const paired = rows.find((l) => l.text === last.text && near(l.start - last.start, b.start - a.start))
  if (!paired) return
  const length = paired.sungUntil - paired.start
  // 两个未标结束的行都可能是长音，按音频边界截短前先查找较短唱法。
  const bounded = (l: LyricPlan['rows'][number], i: number) =>
    l.text === last.text &&
    (l.timed || i + 1 < rows.length) &&
    l.sungUntil - l.start >= 2 &&
    l.sungUntil - l.start <= 8
  if (!rows.some(bounded)) return
  const end = bounded(paired, rows.indexOf(paired)) ? last.start + length : a.end!
  if (end >= chosen[0].end || end > duration) return
  return chosen.map((r, i) =>
    i === 0 ? { ...r, end } : i === other && length > 14 && b.end! < r.end ? { ...r, end: b.end! } : r
  )
}

// 对照两条音频时间轴上的原词，允许歌词服务对两段采用不同分行。
export function alignVoices(plan: LyricPlan, heard: SongSection[], chosen?: Range[]): Range[] | undefined {
  const { rows, duration, candidates } = plan
  const [a, b] = heard
  if (!a?.end || !b?.end || !rows.length) return
  const span = a.end - a.start
  const gap = b.start - a.start
  const take = chosen?.[0]
  // 重复的主歌和副歌可能被索引为四个交替区间。核对两段主歌结束后是否有等延迟新行及相同收束，
  // 避免误判为四次副歌。
  if (
    chosen?.length === 4 &&
    heard.length === 2 &&
    span >= 25 &&
    [0, 2].every(
      (i, j) =>
        chosen[i].end - chosen[i].start > 50 &&
        Math.abs(chosen[i].end - chosen[i + 1].start) < 2 &&
        Math.abs(chosen[i + 1].start - heard[j].start) < 3 &&
        chosen[i + 1].end >= heard[j].end! - 2
    )
  ) {
    const heads = [a, b].map((h) =>
      rows.find((l) => l.timed && l.start >= h.start + 3 && l.start < h.start + 7)
    )
    const tails = [a, b].map((h) => rows.find((l) => l.timed && Math.abs(l.sungUntil - h.end!) < 2))
    if (
      heads[0] &&
      heads[1] &&
      heads[0].text === heads[1].text &&
      tails[0] &&
      tails[1] &&
      tails[0].text === tails[1].text &&
      Math.abs(heads[1].start - heads[0].start - gap) < 1 &&
      candidates.some(
        (c) =>
          c.strong &&
          c.ranges.length === 4 &&
          c.ranges[1].start === heads[0]!.start &&
          c.ranges[3].start === heads[1]!.start
      )
    )
      return [
        { start: heads[0].start, end: tails[0].sungUntil },
        { start: heads[1].start, end: tails[1].sungUntil }
      ]
  }
  // 翻译或改词后可能仅有短尾句逐字重复，须在三段中都核对较长的引入和收尾。
  if (
    !take &&
    heard.length === 3 &&
    span >= 24 &&
    candidates.some(
      (c) =>
        c.ranges.length === 3 &&
        c.ranges.every(
          (r, i) =>
            r.end - r.start < 10 &&
            r.start > heard[i].start + 10 &&
            r.end < heard[i].end! - 4 &&
            Math.abs(r.start - c.ranges[0].start - heard[i].start + a.start) < 1
        )
    )
  ) {
    const heads = heard.map((h) =>
      rows.find(
        (l) => l.timed && l.start >= h.start + 3 && l.start < h.start + 7 && l.sungUntil - l.start >= 5
      )
    )
    const tails = heard.map((h) => rows.find((l) => l.timed && Math.abs(l.sungUntil - h.end!) < 1.5))
    if (
      heads[0] &&
      heads[1]?.text === heads[0].text &&
      heads.every(
        (l, i) => l && tails[i] && Math.abs(l.start - heads[0]!.start - heard[i].start + a.start) < 1
      )
    )
      return heads.map((l, i) => ({ start: l!.start, end: tails[i]!.sungUntil }))
  }
  // 两段主歌共有的弱起不能取代四次以上演唱已确认的副歌。
  if (chosen && chosen.length >= 4 && chosen[0].start >= duration * 0.12) return
  const common = (lag: number) =>
    rows.filter(
      (l) =>
        l.start >= a.start - 5 &&
        l.start < a.end! &&
        l.text.length >= 3 &&
        rows.some((r) => r.text === l.text && Math.abs(r.start - l.start - lag) < 1.5)
    )
  // 三次演唱中最强音频段可能已改词。采纳延伸到或包含副歌的完整主歌前，先核对另一段歌词。
  if (
    take &&
    chosen?.length === 2 &&
    take.end - take.start >= 54 &&
    span >= 22 &&
    Math.abs(gap - (chosen[1].start - take.start)) > 2 &&
    a.start > take.start + 18 &&
    a.start <= take.end + 2
  ) {
    const lag = chosen[1].start - take.start
    const shared = common(lag)
    const start = shared.find((l) => Math.abs(l.start - a.start) < 2)
    const end = shared.find((l) => Math.abs(l.sungUntil - a.end!) < 2.5)
    if (start && end && shared.length >= 3 && end.start > start.start + 10) {
      const other = rows.find((r) => r.text === start.text && Math.abs(r.start - start.start - lag) < 1.5)
      const release = rows.find((r) => r.text === end.text && Math.abs(r.start - end.start - lag) < 1.5)
      if (
        other &&
        release &&
        release.sungUntil <= duration &&
        other.start >= end.sungUntil &&
        release.sungUntil - other.start >= 10
      )
        return [
          { start: start.start, end: end.sungUntil },
          { start: other.start, end: release.sungUntil }
        ]
    }
  }
  if (!take) {
    // 两条较长的逐字歌词可能因行数不足无法独立判定，需结合音频两端边界和下一段演唱前的停顿。
    const complete = candidates.find((c) => {
      const p = c.ranges[0]
      if (c.ranges.length < 3 || Math.abs(p.start - a.start) > 1 || Math.abs(p.end - a.end!) > 2)
        return false
      return rows.some(
        (l, i) =>
          l.timed && l.sungUntil - l.start > 8 && l.sungUntil === p.end && rows[i + 1]?.start - p.end > 5
      )
    })
    if (complete) return complete.ranges
  }
  const matching = common(gap)
  if (matching.length < 3) return
  const clipped =
    take && take.end - take.start >= 54 && take.end - a.end > 12 && Math.abs(take.start - a.start) < 3
  const head = matching.find((l) => l.start >= a.start - (clipped ? 0.5 : 1.5))
  if (!head) return
  // 两段歌词始终相同时，优先选择时间重合的一对，避免偏到前后行。
  if (take && chosen) {
    let ranges = chosen
    const ahead = take.start - head.start
    // 两个相同的引入段不足以推翻从副歌开始的另一次完整演唱，也要核对该段上一行。
    const supportedPickup =
      ahead <= 0 ||
      chosen.length < 3 ||
      chosen.slice(2).some((r) => {
        const i = rows.findIndex((l) => l.start === r.start)
        return i > 0 && rows[i - 1].text === head.text && r.start - rows[i - 1].sungUntil < 1.5
      })
    if (
      supportedPickup &&
      Math.abs(head.start - a.start) < 1 &&
      // 保留完整重复的引入段，除非对齐起点能补回缺失的长行，或歌词计时含尾部空白。
      ((ahead > 6 && ahead < 14 && head.sungUntil - head.start > 6) ||
        (Math.abs(take.start - a.start) > 2 &&
          (chosen.length === 2 || chosen[2].start - chosen[1].end > 1) &&
          ahead < 6 &&
          ahead > -10 &&
          rows.some((l) => !l.timed && l.end === take.end && l.sungUntil - l.start > 14))) &&
      matching.length >= 4 &&
      Math.abs(take.end - a.end) < 5
    ) {
      const exact = candidates.find(
        (c) =>
          c.strong &&
          c.ranges[0].start === head.start &&
          Math.abs(c.ranges[1].start - b.start) < 1 &&
          Math.abs(c.ranges[0].end - take.end) < 1 &&
          Math.abs(c.ranges[1].end - b.end!) < 3 &&
          (c.ranges.length >= chosen.length || head.start < take.start)
      )
      if (exact) ranges = exact.ranges
    }
    const tails = alignTails(plan, heard, ranges)
    if (tails) return tails
    if (ranges !== chosen)
      return [...ranges, ...chosen.filter((r) => r.start >= ranges.at(-1)!.end)].slice(0, 5)
  }
  // 行级歌词有时在间奏中反复显示短尾句，应取首次出现时共有的音频收尾点，忽略末次显示超时。
  if (
    chosen?.length === 2 &&
    matching.length >= 4 &&
    Math.abs(head.start - a.start) <= 1 &&
    chosen.every((r, i) => r.end - heard[i].end! > 6 && Math.abs(heard[i].start - r.start) < 5)
  ) {
    const tags = heard.map((part) =>
      rows.find(
        (l, k) =>
          !l.timed &&
          l.start < part.end! &&
          l.sungUntil > part.end! &&
          l.sungUntil - l.start > 8 &&
          rows[k + 1]?.text === l.text
      )
    )
    if (tags[0] && tags[0].text === tags[1]?.text) {
      const second = rows.find((l) => l.text === head.text && Math.abs(l.start - b.start) < 1)
      if (second && second.start >= a.end && a.end - head.start >= 12 && b.end - second.start >= 12)
        return [
          { start: head.start, end: a.end },
          { start: second.start, end: b.end }
        ]
    }
  }
  const near = head.start - a.start <= 5
  // 即使中间应答句分行不同，音频和两组相隔的短句仍可能吻合。
  if (!take) {
    if (!near || matching.at(-1)!.start - head.start < 10) return
  } else {
    const pickup = take.start - head.start
    const earlier =
      near &&
      pickup > 6 &&
      pickup < 14 &&
      matching.filter((l) => l.start >= head.start && l.start < take.start - 0.5).length >= 2 &&
      Math.abs(a.end - take.end) < 6
    const short =
      take.start < duration * 0.13 &&
      head.start - take.end > 8 &&
      a.end - head.start >= 13 &&
      matching.at(-1)!.start - head.start > 9
    // 较长的重复主歌可能跨越真实副歌，须检查匹配文字是否延续至估计区间后半段。
    const extended = take.end - take.start >= 54 && take.end - a.end < 4
    const later =
      near &&
      head.start - take.start > 7 &&
      head.start < take.end &&
      (extended || take.end < a.start + span * 0.45) &&
      span >= 22 &&
      matching.at(-1)!.start > a.start + span * 0.5
    // 应答多变的副歌可能直到末尾连续重唱才有长文字匹配。若音频延迟一致且两半均有重复歌词，则补回前段。
    const reprise =
      near &&
      Math.abs(b.start - take.start) < 5 &&
      take.start > duration * 0.48 &&
      matching.length >= 4 &&
      matching.at(-1)!.start - head.start > span * 0.55
    if (!earlier && !short && !later && !reprise && !(clipped && near && matching.length >= 5)) return
  }
  const paired = rows.find((l) => l.text === head.text && Math.abs(l.start - head.start - gap) < 1.5)!
  const aligned = [head, paired].map((l, i) => {
    const end = heard[i].end!
    const finish = rows.find(
      (r) => r.start > l.start && Math.abs(r.sungUntil - end) < 2.5 && r.sungUntil <= duration
    )
    return { start: l.start, end: finish?.sungUntil ?? end }
  })
  if (aligned[0].end > paired.start || aligned.some((r) => r.end - r.start < 12)) return
  // 保留对齐段之后独立确认的再现，排除同一次演唱的重叠片段。
  for (const r of chosen ?? []) {
    if (r.start >= aligned.at(-1)!.end && r.end - r.start >= span * 0.55 && aligned.length < 5)
      aligned.push(r)
  }
  return aligned
}

import type { LyricPlan, Range } from './chorusLyrics'
import type { SongSection } from '../shared/songSections'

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

// 两对完整匹配冲突时，优先取较长演唱段，排除短尾句及紧邻其前的主歌。不能仅凭能量转到更响的间奏。
function reconcileTakes(
  plan: LyricPlan,
  chosen: Range[],
  heard: SongSection[],
  drop: (at: number) => number
) {
  const { duration, rows } = plan
  const [a, b] = heard,
    [first, second] = chosen
  if (!a?.end || !b?.end || !second || rows.length < 8) return
  const length = a.end - a.start
  // 主歌密集应答换词后仍可能沿用伴奏与节奏。须两次回落一致、弱起对齐且不吞掉其他段落，才采信完整配对。
  if (
    length >= 35 &&
    a.start < duration * 0.18 &&
    first.start > a.start &&
    first.start - a.start <= 3.5 &&
    a.end > first.end + 8 &&
    a.end <= second.start &&
    Math.min(drop(a.end), drop(b.end)) > 2
  ) {
    const j = chosen.findIndex((r, i) => i > 1 && Math.abs(r.start - b.start) <= 3.5)
    if (
      j > 1 &&
      b.end > chosen[j].end + 8 &&
      b.start >= chosen[j - 1].end &&
      (!chosen[j + 1] || b.end <= chosen[j + 1].start) &&
      Math.abs(first.start - a.start - chosen[j].start + b.start) < 1 &&
      rows.filter((l) => !l.timed && l.start >= first.start && l.start < first.end).length >= 10
    )
      return chosen.map((r, i) =>
        i === 0 ? { start: a.start, end: a.end! } : i === j ? { start: b.start, end: b.end! } : r
      )
  }
  // 末次重复可能吞入后续主歌，需把首尾演唱行与已确认的两段核对。
  const last = heard[2]
  if (
    chosen.length === 3 &&
    heard.length === 3 &&
    last?.end &&
    chosen[2].end > last.end + 10 &&
    [first, second].every(
      (r, i) => Math.abs(r.start - heard[i].start) <= 1 && Math.abs(r.end - heard[i].end!) <= 2
    )
  ) {
    const head = rows.find((l) => l.start === first.start)
    const tail = rows.find((l) => l.end === first.end)
    const start = rows.find(
      (l) =>
        l.timed && l.text === head?.text && l.start >= second.end && Math.abs(l.start - last.start) < 1.5
    )
    const end = rows.find((l) => l.timed && l.text === tail?.text && Math.abs(l.end - last.end!) < 1.5)
    if (start && end && end.start > start.start + 10)
      return [first, second, { start: start.start, end: end.end }]
  }
  // 同起不同词的段落可由两句短应答收尾，再现时末句可能推迟，声学判定要包含换气与末音。
  if (
    length >= 30 &&
    Math.abs(first.start - a.start) < 1 &&
    Math.abs(second.start - b.start) < 1 &&
    a.end - first.end > 10 &&
    Math.abs(a.end - first.end - b.end + second.end) < 2 &&
    drop(b.end) > 5 &&
    drop(a.end) < 1 &&
    chosen.length === 2
  ) {
    const ending = (r: Range, stop: number) => {
      const lines = rows.filter((l) => l.timed && l.start >= r.end - 0.1 && l.start < stop + 4)
      const [last, prior] = lines.slice(-2).reverse()
      if (
        lines.length >= 3 &&
        prior.text.length >= 3 &&
        prior.text.length === last.text.length &&
        Math.abs(prior.end - stop) < 3 &&
        last.start - prior.end > 1 &&
        last.sungUntil > stop + 2 &&
        last.sungUntil <= duration &&
        !rows.some((l) => l.start >= last.sungUntil && l.start < last.sungUntil + 4)
      )
        return last
    }
    const tail = ending(first, a.end),
      echo = ending(second, b.end)
    if (tail && echo && tail.text.length === echo.text.length && tail.sungUntil < second.start)
      return [
        { ...first, end: a.end },
        { ...second, end: echo.sungUntil }
      ]
  }
  // 改词可能使后半段失配。要求两段偏移一致、演唱连续，并在共同收音处有长末句或停顿。
  if (
    length >= 26 &&
    length <= 54 &&
    a.start >= duration * 0.18 &&
    a.start <= duration * 0.45 &&
    Math.abs(first.start - a.start) < 4.5 &&
    Math.abs(first.start - a.start - second.start + b.start) < 1.5 &&
    a.end - first.end > 10 &&
    Math.abs(a.end - first.end - b.end + second.end) < 2.5 &&
    Math.max(drop(first.end), drop(second.end)) < 2 &&
    a.end + 3 <= second.start &&
    (!chosen[2] || b.end + 3 <= chosen[2].start)
  ) {
    const tails = [first, second].map((r, i) => {
      const stop = heard[i].end!
      const fragment = rows.filter((l) => l.start >= r.end - 1 && l.start < stop)
      if (
        fragment.length < 2 ||
        fragment[0].start - r.end > 2 ||
        fragment.some((l, j) => j > 0 && l.start - fragment[j - 1].sungUntil > 3)
      )
        return
      return fragment.find((l) => Math.abs(l.end - stop) < 2.5 && l.end - l.start >= 2.5)
    })
    const [x, y] = tails
    if (
      x &&
      y &&
      (drop(a.end) > 2 || Math.min(x.end - x.start, y.end - y.start) > 6) &&
      !rows.some((l) => l.start >= x.end && l.start < x.end + 2)
    )
      return [
        { ...first, end: Math.max(a.end, x.end) },
        { ...second, end: Math.max(b.end, y.end) },
        ...chosen.slice(2)
      ]
  }
  // 重叠候选可能是连续两半和一次完整演唱，换用更长配对前须确认两个起点和两个终点。
  const earlierLift =
    first.start - a.start > 10 &&
    Math.abs(first.end - a.end) < 3 &&
    Math.max(drop(a.start), drop(b.start)) < -4 &&
    Math.abs(drop(b.end)) < 2
  if (
    length >= 35 &&
    chosen.length >= 3 &&
    a.start < first.start - 2 &&
    (a.end > first.end + 4 || earlierLift)
  ) {
    const paired = plan.candidates.find(
      (c) =>
        c.strong &&
        c.ranges
          .slice(0, 2)
          .every((r, i) => Math.abs(r.start - heard[i].start) < 1 && Math.abs(r.end - heard[i].end!) < 3)
    )
    if (paired)
      return [...paired.ranges, ...chosen.filter((r) => r.start >= paired.ranges.at(-1)!.end)].slice(0, 5)
  }
  if (length < 18 || length > 52 || a.start < duration * 0.21 || a.start > duration * 0.42) return
  // 开头引用可能与副歌词、时相同。要求后续有三段完整演唱，且歌词时间轴确认每次起点。
  if (
    heard.length === 3 &&
    chosen.length >= 4 &&
    first.start < duration * 0.16 &&
    first.end < a.start - 8 &&
    Math.abs(second.start - a.start) < 3 &&
    Math.abs(chosen[2].start - b.start) < 3
  ) {
    const lead = rows.find((l) => l.start === second.start)
    const aligned = heard.map((part) => {
      const head = rows.find((l) => l.text === lead?.text && Math.abs(l.start - part.start) < 3)
      const tail = rows.find((l) => l.timed && Math.abs(l.end - part.end!) < 2 && l.start > part.start + 8)
      if (head && tail && tail.end - head.start >= 12) return { start: head.start, end: tail.end }
    })
    const complete = aligned.filter((r): r is Range => !!r)
    if (complete.length === 3 && complete.every((r, i) => !i || r.start >= complete[i - 1].end))
      return complete
  }
  const delta = first.start - a.start,
    offset = second.start - b.start
  const suffix = delta > 5 && first.end - first.start < 24 && Math.abs(first.end - a.end) < 5
  const nearVerse = Math.abs(first.end - a.start) < 4
  const intro = first.end <= a.start && first.start < duration * 0.16
  const late =
    first.start > a.end + 8 && first.start > duration * 0.4 && first.start < b.end && first.end > b.start
  if (!suffix && !nearVerse && !intro && !late) return
  const lifts = [-drop(a.start), -drop(b.start), drop(a.end), drop(b.end)]
  const power = lifts.reduce((sum, l) => sum + Math.min(6, l), 0)
  const inPart = (start: number, end: number) =>
    rows.filter((l) => l.start >= start - 2 && l.start < end - 1)
  const before = inPart(a.start, a.end)
  if (before.length < 3) return
  if (suffix) {
    let altered: LyricPlan['rows'][number] | undefined
    // 前两段主歌共有的弱起未必属于副歌，要核对下次演唱前的歌词。
    if (chosen.length >= 3 && before.filter((l) => l.start < first.start).length === 1) {
      const prior = rows.find((l) => Math.abs(l.start - a.start) <= 1.5)
      // 同位置换词也可算首句，须有可比的完整乐句和两次强起音，排除上一副歌的残词。
      if (prior && Math.min(lifts[0], lifts[1]) > 2)
        altered = rows.find(
          (l) =>
            l.timed &&
            l.start >= second.end &&
            Math.abs(l.start + delta - chosen[2].start) < 1.5 &&
            Math.abs(l.sungUntil - chosen[2].start) < 1 &&
            Math.abs(l.sungUntil - l.start - (prior.sungUntil - prior.start)) < 2
        )
      if (
        prior &&
        !altered &&
        !rows.some((l) => l.text === prior.text && Math.abs(l.start + delta - chosen[2].start) < 2)
      )
        return
    }
    if (lifts.reduce((v, x) => v + x, 0) < 5 || Math.abs(offset - delta) > 2) return
    const paired = before.filter((l) =>
      rows.some((r) => r.text === l.text && Math.abs(r.start - l.start - (b.start - a.start)) < 1.5)
    )
    const head = paired.find((l) => Math.abs(l.start - a.start) < 1.5)
    if (!head || paired.length < 3 || paired.length < before.length * 0.7) return
    const other = rows.find((r) => r.text === head.text && Math.abs(r.start - b.start) < 1.5)
    if (!other || first.end > other.start) return
    return [
      { ...first, start: head.start },
      { ...second, start: other.start },
      ...chosen.slice(2).map((r, i) => (!i && altered ? { ...r, start: altered.start } : r))
    ]
  }
  // 开头歌词恰在最佳音频匹配起点重复时，该起点可能已是第二次出现。
  if (
    intro &&
    chosen.length >= 3 &&
    Math.abs(second.start - a.start) < 2 &&
    first.end - first.start >= 16 &&
    rows.filter((l) => l.start >= first.start && l.start < first.end).length >= 10
  )
    return
  if (power < 8 || Math.abs(first.start - a.start) < 10) return
  const secondVoice = inPart(b.start, b.end)
  if (
    !secondVoice.length &&
    !(rows.some((l) => l.start < b.start && l.sungUntil > b.end!) && drop(b.end) > 5)
  )
    return
  if (first.start < duration * 0.05 && chosen.length > 2 && power < 9) return
  if (nearVerse && !intro && first.end - first.start < 30 && first.end > a.start + 2) return
  if (chosen.length > 2 && first.start >= duration * 0.15 && first.end - first.start < 30) return
  return heard
    .filter((part, i) => i < 2 || inPart(part.start, part.end!).length > 1)
    .map(({ start, end }) => ({ start, end: end! }))
}

// 用完整录音复核最终歌词候选。起点对齐且末个共同词之后仍有依据，或无逐字时间的长行内确有间断，
// 才移动结束点。
export function vocalEdges(
  plan: LyricPlan,
  chosen: Range[],
  heard: SongSection[],
  drop: (at: number) => number,
  match: (a: number, b: number) => number
) {
  const { rows, candidates, duration } = plan
  const [a, b] = heard
  const [first, second] = chosen
  if (!a?.end || !b?.end || !second || !rows.length) return
  const agreed = reconcileTakes(plan, chosen, heard, drop)
  if (agreed) return agreed
  const near = (x: number, y: number) => Math.abs(x - y) < 1
  // 交替应答的副歌可能提前一整对行开始，要求各次领唱和应答一致。
  if (chosen.length >= 3 && a.start - first.start > 8 && near(a.end, first.end)) {
    const indices = chosen.map((r) => rows.findIndex((l) => l.start === r.start))
    const i = indices[0]
    if (
      i >= 2 &&
      indices.every(
        (k, j) =>
          k >= 2 &&
          rows[k - 2].text === rows[k].text &&
          rows[k - 1].text === rows[i - 1].text &&
          rows[k - 2].text !== rows[k - 1].text &&
          rows[k].start - rows[k - 2].start >= 8 &&
          rows[k].start - rows[k - 2].start <= 16 &&
          (!j || rows[k - 2].start >= chosen[j - 1].end)
      )
    ) {
      return chosen.map((r, j) => ({ ...r, start: rows[indices[j] - 2].start }))
    }
  }
  // 短应答的索引次数可能多于整行。两次独立演唱都从前面的弱起开始时纳入弱起。
  if (
    a.start > duration * 0.48 &&
    chosen.length === 2 &&
    candidates[0]?.ranges.length >= 4 &&
    chosen.every(
      (r, i) => r.start - heard[i].start > 1 && r.start - heard[i].start < 4 && near(r.end, heard[i].end!)
    )
  ) {
    const heads = [a, b].map((t) => rows.find((l) => near(l.start, t.start)))
    if (heads.every((l, i) => l && l.timed && near(l.sungUntil, chosen[i].start))) {
      return chosen.map((r, i) => ({ ...r, start: heads[i]!.start }))
    }
  }
  // 若三个起点覆盖相同收尾和完整音频配对，优先于短引入的重复。
  if (
    chosen.length >= 3 &&
    a.start - first.start > 4 &&
    a.start - first.start < 10 &&
    near(first.end, a.end) &&
    near(second.end, b.end) &&
    a.end - a.start >= 18
  ) {
    const aligned = candidates.find(
      (c) =>
        c.strong &&
        c.ranges.length === chosen.length &&
        near(c.ranges[0].start, a.start) &&
        near(c.ranges[1].start, b.start) &&
        c.ranges.every(
          (r, i) =>
            near(r.end, chosen[i].end) &&
            Math.abs(r.start - chosen[i].start - (a.start - first.start)) < 1.5
        )
    )
    if (
      aligned &&
      rows.filter((l) => l.timed && l.start >= first.start && l.start < aligned.ranges[0].start).length >= 2
    )
      return aligned.ranges
  }
  if (Math.abs(first.start - a.start) > 3 || first.end >= second.start) return
  const diff = a.end - first.end
  const fall = drop(a.end)

  // 三段收尾后可能重复同词短尾声。每个切点均须有真实词尾，首段在尾声前还须有间隔，不能按行长推断。
  if (
    chosen.length >= 3 &&
    heard.length >= 3 &&
    diff < -3 &&
    fall > 2 &&
    chosen
      .slice(0, 3)
      .every((r, i) => Math.abs(heard[i].start - r.start) < 1.5 && r.end - heard[i].end! > 3)
  ) {
    const last = chosen
      .slice(0, 3)
      .map((r, i) =>
        rows.findIndex((l) => l.timed && Math.abs(l.sungUntil - heard[i].end!) < 1.5 && l.start > r.start)
      )
    const head = rows[last[0]],
      coda = rows[last[0] + 1]
    if (
      head &&
      coda &&
      coda.start - head.sungUntil > 0.5 &&
      last.every(
        (j, i) =>
          j >= 0 &&
          rows[j].text === head.text &&
          rows[j + 1]?.text === coda.text &&
          near(rows[j + 1].end, chosen[i].end)
      )
    )
      return chosen.map((r, i) => (i < last.length ? { ...r, end: rows[last[i]].sungUntil } : r))
  }
  const contrast = match(a.end - 6, b.end - 6)
  const open = rows.find(
    (l) =>
      !l.timed &&
      l.start < first.end &&
      l.start < a.end! &&
      l.sungUntil > a.end! &&
      l.sungUntil - l.start > 14 &&
      first.end - l.start <= 8.01
  )
  let end = first.end
  // 不同应答可汇入同一计时末行。长音频延续吻合时保留两个真实词尾。
  if (diff > 10 && diff < 25 && near(first.start, a.start) && near(second.start, b.start)) {
    const tail = rows.find((l) => l.timed && l.start > first.end && Math.abs(l.sungUntil - a.end!) < 2.5)
    const echo =
      tail &&
      rows.find(
        (l) =>
          l.timed && l.text === tail.text && l.start > second.end && Math.abs(l.sungUntil - b.end!) < 2.5
      )
    if (tail && echo && tail.sungUntil <= second.start && echo.sungUntil <= (chosen[2]?.start ?? duration))
      return [{ ...first, end: tail.sungUntil }, { ...second, end: echo.sungUntil }, ...chosen.slice(2)]
  }
  // 确认再次唱出相同末句优先于响度下降。行级歌词用边界明确的另一段估计时长。
  if (open && Math.abs(diff) < 3 && fall > 4) {
    const replies = rows.filter(
      (l) =>
        l.text === open.text &&
        l.start > first.end &&
        l.sungUntil - l.start >= 2 &&
        l.sungUntil - l.start <= 8
    )
    if (diff < 0 && replies.some((l) => near(l.sungUntil - l.start, first.end - open.start))) return
    if (diff > 0 && drop(first.end) > fall) return

    end = a.end
  } else if (
    diff >= 4 &&
    diff <= 16 &&
    (fall > 5 || (fall > 1 && contrast > 0.35) || (fall > 3 && drop(b.end) > 3))
  ) {
    // 音乐延续时末次应答仍可能变化。
    const tail = rows.find(
      (l) => l.timed && l.start >= first.end - 0.1 && Math.abs(l.sungUntil - a.end!) < 1.2
    )
    end = tail?.sungUntil ?? a.end
  } else if (diff < -5 && diff >= -16 && fall > 1.5) {
    // 收尾后仍有相同歌词才算演唱延伸，排除间奏或长副歌后段。
    const last = rows.find((l) => near(l.end, a.end!) && l.start >= a.start)
    const repeated = rows.some(
      (l) =>
        l.start >= a.end! - 1 &&
        l.start < first.end &&
        rows.some((r) => l.text === r.text && Math.abs(r.start - l.start - (b.start - a.start)) < 3)
    )
    const sustained = rows.some((l) => l.timed && near(l.start, a.end!) && l.sungUntil - l.start > 14)
    if (last && !sustained && !repeated && (contrast > 0.4 || drop(b.end) > 4) && (last.timed || fall > 5))
      end = last.end
  }
  if (end !== first.end && end <= second.start && end <= duration && end - first.start >= 12)
    return [{ ...first, end }, ...chosen.slice(1)]
}

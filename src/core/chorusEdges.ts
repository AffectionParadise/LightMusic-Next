// 帧长半秒，两段共用延迟。motion 比较局部去均值后的频谱变化，timbre 比较原始频谱包络，
// 边缘差异可区分相同伴奏与演唱。
export type Evidence = {
  weightedLevel: (i: number, len: number) => number
  frames: number
  gap: number
  moving: (Float32Array | undefined)[]
  entry: Float64Array
  exit: Float64Array
  motion: (i: number, len: number) => number
  timbre: (i: number, len: number) => number
  level: (i: number, len: number) => number
}

// 引入不同的第三段可独立佐证副歌起点。先排序所有对齐结果，最佳项重叠时不能提升更弱更短的回声。
function returningHook(from: number, end: number, s: Evidence) {
  const { moving, entry, gap, frames } = s
  const length = end - from
  if (length < 42) return from
  const sums = new Float64Array(length + 1)
  const mean = (k: number, n: number) => (sums[k + n] - sums[k]) / n
  let interior = false,
    pickup = from,
    complete = false
  let pickupScore = 0
  let best = 0.52,
    start = from
  for (let lag = 24 - end; lag < frames - end + 5; lag++) {
    if (Math.abs(lag) < length * 0.6 || Math.abs(gap - lag) < length * 0.5) continue
    for (let k = 0; k < length; k++) {
      const a = moving[k + from],
        b = moving[k + from + lag]
      let dot = 0
      if (a && b) for (let band = 0; band < a.length; band++) dot += a[band] * b[band]
      sums[k + 1] = sums[k] + dot
    }
    const tail = mean(length - 14, 14)
    if (tail < 0.16) continue
    // 两半旋律相同时，翻译后的末段可能匹配第三次完整演唱的开头，优先保留完整段。
    if (
      Math.abs(lag) >= length - 4 &&
      Math.abs(gap - lag) >= length - 4 &&
      mean(0, length) > (Math.min(entry[from], entry[from + gap]) > 0.45 ? 0.45 : 0.5) &&
      mean(0, 16) > 0.42 &&
      tail > 0.35
    )
      complete = true
    for (let d = 10; d <= Math.min(60, length - 29); d++) {
      const i = from + d,
        other = i + lag
      if (other < 0) continue
      const match = mean(d, length - d)
      const onset = mean(d, 14)
      if (match < 0.32 || onset < 0.25) continue
      const before = mean(Math.max(0, d - 14), Math.min(14, d))
      const score =
        0.65 * match +
        0.4 * onset -
        0.45 * before +
        0.15 * tail +
        0.075 * entry[i] +
        0.06 * entry[other] -
        0.001 * d
      // 重复伴奏会使整段主歌像第三次演唱。录音开头等间隔的匹配可独立定位较短副歌。
      if (
        lag < 0 &&
        Math.abs(lag + gap) <= 2 &&
        other <= 10 &&
        i - from <= length / 2 &&
        match > 0.48 &&
        onset > 0.4 &&
        before < 0.2 &&
        Math.min(entry[i], entry[i + gap]) > 0.15
      ) {
        const joint = score + 0.25 * Math.min(entry[i], entry[i + gap])
        if (joint > pickupScore) {
          pickupScore = joint
          pickup = i
        }
      }
      if (score <= best) continue
      best = score
      // 独立再现须有新起点、至少 16 秒内容且与两段分离，不能从第二段中途开始。
      const between = other >= end && end + lag <= from + gap
      interior = between
      const separate =
        between || other >= end + gap || (end + lag <= from && (other < 10 || lag < -length - 12))
      start =
        separate &&
        match > 0.39 &&
        before < 0.23 &&
        onset > 0.36 &&
        i < 0.44 * frames &&
        end - i >= 32 &&
        d <= length * 0.51 &&
        // 丢弃近半个乐句前，须在两段中都找到起点。
        (d < length * 0.4 || Math.min(entry[i], entry[i + gap]) > 0) &&
        (entry[i] + entry[i + gap] > 0.02 ||
          (other >= end + gap && match > 0.52 && onset > 0.5 && before < 0.18 && entry[i] > 0.12))
          ? i
          : from
    }
  }
  if (complete) return pickupScore > 0.67 ? pickup : from
  // 中间主歌可能仅末尾相同而起音不同，检查两段完整演唱有无更早的共同起点。
  if (interior && start !== from) {
    let attack = 0.2,
      opening = start
    for (let i = from + 8; i <= start - 8; i++) {
      const lift = Math.min(entry[i], entry[i + gap])
      // 整段主歌高度相关时，内部小幅共同重音不能推翻独立起点。
      const lead = s.motion(i, start - i)
      if (lift > attack && lead > 0.26 && lead < 0.5) {
        attack = lift
        opening = i
      }
    }
    return opening
  }
  return start
}

function findEntrance(from: number, end: number, s: Evidence) {
  const { gap, frames, entry, motion, timbre, level } = s
  const attack = (k: number) => entry[k] + 0.5 * entry[k + gap]
  const rise = (k: number, len: number) => level(k, len) - level(k - 4, 4)
  const step = (k: number) => Math.min(rise(k, 6), rise(k + gap, 6))
  const previous = motion(from - 12, 12)
  let start = from
  // 最佳配对从已匹配乐句中途开始时，确认音色确有变化再补回前半段。
  const weak = previous > 0.28 && attack(from) < 0.3
  if ((previous > 0.45 || weak) && attack(from) < 1.2) {
    let best = weak ? 1 : 1.3
    for (let k = Math.max(14, from - 52, end - 130, end - gap + 3); k <= from - 30; k++) {
      // 选定帧起音弱时，可结合共同增强和频谱变化吻合度突升恢复轻声开头。
      const before = motion(k - 12, 12)
      const quiet =
        weak && attack(k) > 0.2 && step(k) > 0.5 && before < 0.28 && motion(k, 16) - before > 0.28
      if (
        (!quiet && (rise(k, 6) < 3 || before < 0.24)) ||
        motion(k, from - k) < 0.48 ||
        motion(k, 14) < 0.46 ||
        timbre(k, 16) < 0.36 ||
        timbre(k - 12, 12) > 0.2 ||
        motion(k + 12, 14) < 0.4
      )
        continue
      const score =
        attack(k) +
        (quiet ? motion(k, 16) - before : 0) +
        0.6 * (timbre(k, 16) - timbre(k - 12, 12)) +
        0.05 * step(k) +
        0.55 * timbre(k + 4, 16) -
        0.008 * (from - k)
      if (score > best) {
        best = score
        start = k
      }
    }
  }
  if (start !== from) return start
  // 预副歌和副歌可同拍且重复间隔相同。把首个重复小节定为副歌前，先查段内换气、配器变化或共同强拍。
  const long = end - from >= 90
  if ((previous > 0.24 || long) && from < 0.35 * frames) {
    let best = Math.max(0, attack(from) + 0.16)
    for (let k = from + 10; k <= Math.min(from + (long ? 64 : 50), end - 34); k++) {
      // 整节连副歌重复时相关度可能不变，要求两段都在后一个强拍增强。
      const downbeat = attack(k) > 1.45 && step(k) > 3.5 && motion(k, 16) > 0.42
      const secondLift =
        long &&
        k - from >= 36 &&
        end - k >= 36 &&
        downbeat &&
        motion(k - 12, 12) > 0.25 &&
        motion(k, 16) > 0.45 &&
        timbre(k + 2, 16) > 0.3
      if (!secondLift && (previous <= 0.24 || k - from > 50)) continue
      const change = timbre(k + 2, 16) - timbre(k - 12, 12)
      const lift = rise(k, 5)
      // 若换气后的乐句匹配更不稳定，不应因副歌中间换气而丢弃前半段。
      if (motion(k, 16) + 0.1 < motion(from, 16)) continue
      const rest =
        lift > 4 && step(k) > 1 && attack(k) > 0.55 && motion(k + 4, 12) > 0.38 && timbre(k - 10, 10) < 0.1
      const transition =
        attack(k) > 0.5 && change > 0.25 && timbre(k + 2, 16) > 0.32 && motion(k, 14) > 0.37
      const score = attack(k) + 0.1 * lift + change
      if ((rest || downbeat || transition) && score > best) {
        best = score
        start = k
      }
    }
  }
  return start === from && previous > 0.32 && attack(from) > 0.22 ? returningHook(from, end, s) : start
}

// 桥段可在演唱结束后延续节奏。仅当共同低谷后频谱分离或音量显著下降，且有明确新起音时切分。
function findRelease(start: number, end: number, s: Evidence) {
  const { gap, entry, exit, level, timbre } = s
  let best = 0,
    release = end
  for (let k = start + 32; k <= end - 26; k++) {
    const dip = Math.min(exit[k], exit[k + gap])
    if (dip <= 0.1) continue
    let after = 0
    for (let d = 4; d <= 12; d += 2) after = Math.max(after, Math.min(entry[k + d], entry[k + gap + d]))
    if (after <= 0.05) continue
    const tail = timbre(k, end - k)
    const loss = timbre(start + 2, k - start - 2) - tail
    const drop = (i: number) => level(i - 4, 4) - level(i, 6)
    const change = loss > 0.25 && tail < 0.4 && timbre(start, 20) > 0.29 && timbre(start, k - start) > 0.4
    // 副歌两半之间常有短暂音量下降，若频谱包络依然相似，须两段均明显回落。
    const first = drop(k),
      second = drop(k + gap)
    const breakAfterPhrase =
      k - start > 44 && Math.min(first, second) > (loss > 0 ? 2 : 5) && Math.max(first, second) > 4
    const score = dip + after * 0.25 + 0.3 * loss
    if (score <= best || (!change && !breakAfterPhrase)) continue
    best = score
    release = k + 4
    for (let t = k + 4; t <= k + 12; t++) {
      if (entry[t] > 0.25 && entry[t + gap] > 0) {
        release = t
        break
      }
    }
  }
  return release
}

// 两段同时短暂改变编曲时节拍可延续，在新强拍前匹配结束处截止。
function settleRelease(start: number, original: number, s: Evidence) {
  const { entry, exit, gap, frames, motion, level } = s
  const limit = frames - gap
  const rise = (i: number) => level(i, 6) - level(i - 4, 4)
  const onset = (i: number) => Math.min(entry[i], entry[i + gap])
  let best = 0,
    end = original
  for (let k = Math.max(start + 30, original - 26); exit[original] < 0.25 && k <= original - 9; k++) {
    const power = motion(k - 12, 12),
      tail = motion(k + 1, 10)
    if (power < 0.5 || tail > 0.4 || power - tail < 0.3 || onset(k) < 0.35) continue
    let peak = 0
    for (let i = k; i <= k + 5; i++)
      if (onset(i) > 0.65) peak = Math.max(peak, Math.min(rise(i), rise(i + gap)))
    if (peak < 1.2) continue
    const score = power - tail + 0.1 * onset(k)
    if (score > best) {
      best = score
      end = k
    }
  }
  if (end !== original) return end
  // 改写末句可使匹配提前中断，要求两条时间轴均回落且下一句未恢复匹配。
  if (
    exit[original] < 0.2 &&
    original - start > 56 &&
    motion(original - 14, 14) > 0.32 &&
    motion(original, 8) < 0.12 &&
    exit[original + gap] < 0.18
  ) {
    for (let k = original + 6; k <= Math.min(limit - 8, original + 21, gap + start - 4); k++) {
      if (
        exit[k + gap] >= 0.48 &&
        rise(k + gap) <= -2 &&
        rise(k) <= -1 &&
        motion(k - 6, 6) <= 0.15 &&
        motion(k, 8) <= 0.08
      )
        return k
    }
  }
  // 两段已有收音点则保留，否则吸附到附近伴随频谱活动下降的音量变化处。
  if (exit[original] < 0 || Math.min(exit[original], exit[original + gap]) > 0.2 || original - start < 30)
    return original
  const drop = (i: number, w: number) =>
    Math.max(-4, Math.min(6, s.weightedLevel(i - w, w) - s.weightedLevel(i, w)))
  const score = (k: number) =>
    0.18 * drop(k, 8) +
    0.06 * drop(k + gap, 8) +
    0.08 * drop(k, 4) +
    1.3 * (motion(k - 10, 10) - motion(k, Math.min(10, limit - k))) -
    0.05 * Math.abs(original - k)
  if (original >= limit) return original
  best = score(original) + 0.08
  for (
    let k = Math.max(start + 26, original - 8);
    k <= Math.min(limit - 8, original + 5, start + gap - 3);
    k++
  ) {
    if (motion(k - 10, 10) < 0.35 || motion(k, 8) > 0.23 || exit[k] < 0.1) continue
    if (
      k < original &&
      motion(k, original - k) > 0.3 &&
      motion(original, 8) < 0.05 &&
      (exit[original] > 0.45 || exit[original + gap] > 0.35)
    )
      continue
    if (k > original + 2 && (motion(original, k - original) < 0.2 || exit[original + gap] > 0.5)) continue
    if (k < original && motion(original, 4) < -0.15 && exit[original] > 0.4) continue
    const value = score(k)
    if (value > best) {
      best = value
      end = k
    }
  }
  return end
}

// 局部峰值可能是末音节起点。越过暂定切点追踪共同轮廓直至分离，两条时间轴均按半秒帧索引。
function followPhrase(start: number, end: number, s: Evidence) {
  const { gap, frames, motion, exit, level } = s
  const limit = Math.min(frames - gap - 10, start + 132, start + gap - 3)
  if (end >= limit || motion(end - 10, 10) < 0.35 || motion(end, 4) < 0.25) return end
  const near = motion(end, 10)
  if (near < 0.2 || (exit[end] > 0.45 && motion(end, 4) < 0.5)) return end
  // 多个乐句比单个持续音需要更强依据。
  const continuing =
    motion(end, 24) > 0.44 && exit[end] < 0.22 && exit[end] + Math.max(0, exit[end + gap]) < 0.36
  let chosen = end,
    best = 0.48
  for (let k = end + 4; k <= limit; k++) {
    const extra = k - end
    const whole = motion(end, extra)
    if (whole < 0.26 || (extra > 10 && motion(k - 8, 8) < 0.18)) break
    const tail = motion(k - 10, 10),
      after = motion(k, 10)
    const drop = level(k - 6, 6) - level(k, 8)
    if (tail < 0.39 || after > 0.31 || tail - after < 0.27) continue
    if (extra <= 12) {
      if (motion(end, 4) < 0.32) continue
      if (drop < 3 && !(motion(end - 12, 12) > 0.6 && after < 0.08 && whole > 0.35)) continue
    } else if (!continuing || whole < 0.42) continue
    const score =
      tail -
      after +
      0.24 * exit[k] +
      0.14 * exit[k + gap] +
      0.03 * Math.min(5, Math.max(-1, drop)) +
      0.16 * (whole - 0.4) +
      (extra > 12 ? 0.08 : 0)
    if (score > best) {
      best = score
      chosen = k
    }
  }
  return chosen
}

export function refineAudioEdges(from: number, end: number, evidence: Evidence) {
  const start = findEntrance(from, end, evidence)
  const release = findRelease(start, end, evidence)
  if (release !== end) return { start, end: release }
  const sustained = followPhrase(start, end, evidence)
  return { start, end: sustained === end ? settleRelease(start, end, evidence) : sustained }
}

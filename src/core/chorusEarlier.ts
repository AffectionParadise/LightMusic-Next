// 末两次副歌可能掩盖不同间隔的较弱首段。分别用两次演唱比对首段两半，排除器乐弱起和单次循环。
export function earlierTake(
  start: number,
  end: number,
  gap: number,
  moving: (Float32Array | undefined)[],
  entry: Float64Array,
  exit: Float64Array,
  valid: (k: number) => boolean
) {
  const n = moving.length
  const len = end - start,
    half = Math.floor(len / 2)
  if (start < n * 0.33 || len < 42 || len > 84 || end + gap > n) return
  let best = -Infinity,
    answer
  for (
    let k = Math.max(6, Math.floor(n * 0.07));
    k <= Math.min(start - len - 3, start - Math.ceil(n * 0.16));
    k++
  ) {
    if (!valid(k)) continue
    let lead = 0,
      head = 0,
      tail = 0,
      total = 0,
      both = 0,
      pre = 0,
      post = 0
    for (let j = -8; j < len + 6; j++) {
      const x = moving[k + j],
        a = moving[start + j],
        b = moving[start + gap + j]
      if (!x || !a || !b) continue
      let u = 0,
        v = 0
      for (let i = 0; i < x.length; i++) {
        u += x[i] * a[i]
        v += x[i] * b[i]
      }
      const y = (u + v) / 2
      if (j < 0) {
        lead += u / 8
        if (j >= -6) pre += y / 6
        continue
      }
      if (j >= len) {
        post += y / 6
        continue
      }
      if (j < half) head += y / half
      else tail += y / (len - half)
      total += y / len
      both += Math.min(u, v) / len
    }
    const score =
      total +
      0.35 * Math.min(head, tail) +
      0.12 * both +
      0.055 * entry[k] +
      0.03 * exit[k + len] -
      0.11 * Math.abs(k / n - 0.26)
    if (score > best) {
      best = score
      answer = { k, head, tail, both, pre, post, lead }
    }
  }
  if (!answer) return
  const { k, both, head, tail, pre, post } = answer
  // 开头独立引用与两段完整副歌可能共享伴奏。出现过早或间隔不规则时，要求前几小节也能引入这两段。
  const interval = start - k
  if ((k < n * 0.12 || interval < gap * 0.6 || interval > gap * 1.25) && answer.lead < 0.28) return
  if (
    entry[k] > 0.22 &&
    exit[k + len] > 0 &&
    both > 0.32 &&
    Math.min(head, tail) > 0.3 &&
    pre < 0.56 &&
    post < 0.35
  )
    return { start: k / 2, end: (k + len) / 2 }
}

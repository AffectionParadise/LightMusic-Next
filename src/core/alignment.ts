import type { Line } from './lyrics'

// 用不同语言里相同的相邻词判断首行译文是否缺失。
function pairs(text: string) {
  const result = new Set<string>()
  let last = '',
    end = 0
  for (const item of text.toLowerCase().matchAll(/\p{Script=Latin}[\p{Script=Latin}\p{M}]*/gu)) {
    const word = item[0]
    if (last.length >= 3 && word.length >= 3 && !text.slice(end, item.index).trim())
      result.add(last + ' ' + word)
    last = word
    end = item.index + word.length
  }
  return result
}
function delayed(lines: Line[], subs: Line[]) {
  if (subs.length < 3 || subs[0].text || !subs[1].text) return
  const start = lines.findIndex((l) => l.time >= subs[0].time - 0.001)
  if (start < 0 || start + subs.length > lines.length) return
  for (let j = 0; j < subs.length; j++) {
    const time = lines[start + j].time
    if (Math.abs(time - subs[j].time) > 0.001 || (j && time - lines[start + j - 1].time <= 0.001)) return
  }
  let previous = pairs(lines[start].text),
    match = false
  for (let i = 1; i < subs.length; i++) {
    const words = [...pairs(subs[i].text)],
      current = pairs(lines[start + i].text)
    const a = words.some((x) => previous.has(x)),
      b = words.some((x) => current.has(x))
    if (b && !a) return
    if (a && !b) match = true
    previous = current
  }
  function repeats(first: number) {
    const mapped = new Map<string, string>()
    const repeated = new Set<string>(),
      conflicts = new Set<string>()
    for (let i = 1; i < subs.length; i++) {
      const sub = subs[i].text
      if (!sub) continue
      const original = lines[first + i - 1].text
      if (!mapped.has(sub)) mapped.set(sub, original)
      else if (mapped.get(sub) === original) repeated.add(sub)
      else conflicts.add(sub)
    }
    for (const key of conflicts) repeated.delete(key)
    return repeated.size
  }
  if (match || repeats(start) >= repeats(start + 1) + 2)
    for (let i = 1; i < subs.length; i++) subs[i].time = lines[start + i - 1].time
}
type Key = 'sub' | 'roman' | 'kana'

// 内文已有按标识关联的副轨时只补空位。相同文本可补上独立字钟，不能套到另一句上。
function attach(line: Line, track: Line, key: Key) {
  if (!track.text || (line[key] && line[key] !== track.text)) return
  line[key] = track.text
  const words = key === 'sub' ? 'subWords' : key === 'roman' ? 'romanWords' : 'kanaWords'
  if (track.words.length && !line[words]?.length) line[words] = track.words
}

export function align(lines: Line[], subtitles: Line[], key: Key, timed = true) {
  if (!lines.length || !subtitles.length) return
  if (!timed) {
    // 纯文本仅在行数一致时配对。不把另一条音轨的时间赋给无时钟的原文。
    if (lines.length === subtitles.length)
      lines.forEach((line, i) => {
        if (!line[key] && subtitles[i].text) line[key] = subtitles[i].text
      })
    return
  }
  if (!subtitles.some(l => l.words.length)) delayed(lines, subtitles)
  const rows = subtitles.filter(l => l.text)
  const tick = (l: Line) => Math.round(l.time * 1000)
  let left = 0, right = 0
  function gap(i: number, j: number) {
    if (i > left && j > right) matchGap(lines.slice(left, i), rows.slice(right, j), key)
  }
  // 精确到毫秒的时间先固定，再在相邻锚点之间配对。这样长文档中漏行不会带偏后续整轨。
  for (let i = 0, j = 0; i < lines.length && j < rows.length;) {
    const t = tick(lines[i])
    if (t < tick(rows[j])) { i++; continue }
    if (t > tick(rows[j])) { j++; continue }
    gap(i, j)
    let end = i + 1, stop = j + 1
    while (end < lines.length && tick(lines[end]) === t) end++
    while (stop < rows.length && tick(rows[stop]) === t) stop++
    // 同刻多声部按文件顺序。稀疏的已绑定注解可能仅属于第二声部，不能复制到主唱。
    if (end - i > stop - j) {
      const bound = new Map<string, Line[]>()
      for (let k = end - 1; k >= i; k--) {
        const value = lines[k][key]
        if (!value) continue
        const matches = bound.get(value) ?? []
        matches.push(lines[k])
        bound.set(value, matches)
      }
      for (; j < stop; j++) {
        const owner = bound.get(rows[j].text)?.pop()
        if (owner) { attach(owner, rows[j], key); continue }
        while (i < end && lines[i][key]) i++
        if (i < end) attach(lines[i++], rows[j], key)
      }
    } else {
      for (; i < end; i++, j++) attach(lines[i], rows[j], key)
    }
    i = left = end
    j = right = stop
  }
  gap(lines.length, rows.length)
}

function matchGap(lines: Line[], rows: Line[], key: Key) {
  const n = lines.length, m = rows.length
  // 无精确锚点的大区间改用单调双指针。优先更近的相邻行，并保持每个词只消费一次。
  if (n * m > 4000000) {
    let i = 0, j = 0
    while (i < n && j < m) {
      const a = lines[i].time, b = rows[j].time, d = Math.abs(a - b)
      if (a < b && (d > 2.5 || (i + 1 < n && Math.abs(lines[i + 1].time - b) < d))) i++
      else if (d > 2.5 || (b < a && j + 1 < m && Math.abs(rows[j + 1].time - a) < d)) j++
      else attach(lines[i++], rows[j++], key)
    }
    return
  }
  const decisions = new Uint8Array(n * m)
  let prev = new Float64Array(m + 1),
    next = new Float64Array(m + 1)
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const pos = (i - 1) * m + j - 1
      let score = prev[j]
      if (next[j - 1] > score) {
        score = next[j - 1]
        decisions[pos] = 1
      }
      const distance = Math.abs(lines[i - 1].time - rows[j - 1].time)
      const match = prev[j - 1] + (2.5 - distance)
      if (distance <= 2.5 && match >= score) {
        score = match
        decisions[pos] = 2
      }
      next[j] = score
    }
    const tmp = next
    next = prev
    prev = tmp
  }
  let i = n,
    j = m
  while (i && j) {
    const decision = decisions[(i - 1) * m + j - 1]
    if (decision === 2) attach(lines[--i], rows[--j], key)
    else if (decision === 1) j--
    else i--
  }
}

import type { Line } from './lyrics'

// Adjacent words shared across languages help disambiguate a missing first translation.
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
export function align(lines: Line[], subtitles: Line[], key: 'sub' | 'roman' | 'kana') {
  // Real word clocks belong to the secondary track. Only correct offsets on untimed text.
  if (!subtitles.some((l) => l.words.length)) delayed(lines, subtitles)
  function attach(line: Line, track: Line) {
    line[key] = track.text
    if (key !== 'kana' && track.words.length) line[key === 'sub' ? 'subWords' : 'romanWords'] = track.words
  }
  const rows = subtitles.filter((l) => l.text)
  const n = lines.length,
    m = rows.length
  if (!n || !m) return
  // Keep adversarial files from allocating a quadratic table in the main process.
  if (n * m > 4000000) {
    let j = 0
    for (const l of lines) {
      while (j < m && rows[j].time < l.time - 2.5) j++
      if (j < m && Math.abs(rows[j].time - l.time) <= 2.5) attach(l, rows[j++])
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
    if (decision === 2) attach(lines[--i], rows[--j])
    else if (decision === 1) j--
    else i--
  }
}

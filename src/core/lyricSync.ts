import { parseLyric, type Line } from './lyrics'

export type LyricGap = {
  number: number
  owner: number
  side: 'before' | 'after'
  slot: number
  text: string
  kind: 'section' | 'tag' | 'text'
  previous?: Line
  next?: Line
}

function kindOf(text: string): LyricGap['kind'] {
  const match = /^\s*[[【［]([^\]】］]{1,100})[\]】］]\s*$/.exec(text)
  if (!match) return 'text'
  return /^(?:(?:pre[- ]?)?chorus|verse|bridge|intro|outro|interlude|hook|refrain|instrumental|solo|主歌|副歌|间奏|前奏|尾声|尾奏|合唱|过渡|桥段)(?:\s*[\d一二三四五六]+)?$/i.test(
    match[1].trim()
  )
    ? 'section'
    : 'tag'
}

// Follow the reader's order, including consecutive gaps. Synthetic interludes
// are neither source rows nor usable anchors. No scan per playback tick.
export function lyricGaps(lines: Line[]) {
  const gaps: LyricGap[] = []
  let previous: Line | undefined
  let number = 0
  let pending = 0
  function collect(owner: number, side: LyricGap['side']) {
    lines[owner][side]?.forEach((text, slot) => {
      if (text.trim())
        gaps.push({ number: ++number, owner, side, slot, text, kind: kindOf(text), previous })
    })
  }
  lines.forEach((line, i) => {
    collect(i, 'before')
    if (!line.kind && line.text.trim() && Number.isFinite(line.time) && line.time >= 0) {
      number++
      while (pending < gaps.length) gaps[pending++].next = line
      previous = line
    }
    collect(i, 'after')
  })
  return { gaps, timed: number - gaps.length }
}

export function readLyricClock(value: string) {
  const raw = value.trim()
  const text = raw.startsWith('[') && raw.endsWith(']') ? raw.slice(1, -1) : raw
  const match = /^(\d{1,5}):([0-5]\d)(?:[.,](\d{1,3}))?$/.exec(text)
  if (!match) return
  return (+match[1] * 60 + +match[2]) * 1000 + Number((match[3] || '').padEnd(3, '0'))
}

export function canPlaceLyric(gap: LyricGap, ms: number, duration: number, offset: number) {
  const time = ms / 1000
  return (
    Number.isSafeInteger(ms) &&
    ms >= 0 &&
    time >= offset &&
    (duration <= 0 || time - offset < duration) &&
    (!gap.previous || time > gap.previous.time) &&
    (!gap.next || time < gap.next.time)
  )
}

// Only a reader-selected line gets a time. Keep every adjacent note and every
// original word clock, including backing vocals, in its own source order.
export function placeLyric(lines: Line[], index: number, ms: number, duration: number, offset: number) {
  const gap = lyricGaps(lines).gaps[index]
  if (!gap || !canPlaceLyric(gap, ms, duration, offset)) return
  const owner = { ...lines[gap.owner] }
  const rows = owner[gap.side]!
  const left = rows.slice(0, gap.slot)
  const right = rows.slice(gap.slot + 1)
  const placed: Line = { time: ms / 1000, text: gap.text, words: [] }
  delete owner[gap.side]
  if (left.length) {
    if (gap.side === 'after') owner.after = left
    else placed.before = left
  }
  if (right.length) placed.after = right
  const voices = lines.slice()
  voices.splice(gap.owner, 1, ...(gap.side === 'before' ? [placed, owner] : [owner, placed]))
  if (gap.side === 'before' && owner.documentMeta) {
    placed.documentMeta = owner.documentMeta
    delete owner.documentMeta
  }
  return parseLyric(
    '',
    '',
    '',
    voices.filter((line) => !line.kind)
  )
}

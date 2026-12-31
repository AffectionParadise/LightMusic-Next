import { load } from 'cheerio'
import { record, sec } from './importTimeline'
import { cues } from './subtitleTiming'
import { wordLine, type Cue } from './structuredLyrics'

const valid = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= 604800000
const breaks = /\r\n|[\n\r\u2028\u2029]/
const heading =
  /^\s*\[(?:verse|chorus|pre[- ]?chorus|post[- ]?chorus|intro|outro|bridge|hook|instrumental|interlude|solo|refrain)(?:\s+\d+)?(?:\s*:[^\]]*)?\]\s*$/i

// 对齐导出有时将段名、换行和下一行的第一个字放在同一条记录中。
// 空白附加到前一个音节，不为它单独分配扫字时间。无分行标记时用长停顿分句。
function stream(parts: Cue[], sections: boolean) {
  const rows: Cue[] = []
  const explicit = parts.some((p) => breaks.test(p.text))
  let line: Cue[] = []
  function flush() {
    if (!line.length) return
    const last = line.at(-1)!
    last.text = last.text.trimEnd()
    const text = line.map((w) => w.text).join('')
    if (!sections || !heading.test(text)) {
      if (rows.length >= 50000) throw Error('Too many aligned lines')
      rows.push(wordLine({ text, start: line[0].start, end: last.end }, line))
    }
    line = []
  }
  let previous = -1
  for (const { start, end, text } of parts) {
    if (!valid(start) || !valid(end) || start < previous || end < start || typeof text !== 'string')
      throw Error('Invalid aligned token')
    previous = start
    if (!explicit && line.length && start - line.at(-1)!.end >= 2000) flush()
    for (const [i, chunk] of text.split(breaks).entries()) {
      if (i || line.length >= 2048) flush()
      const body = line.length ? chunk : chunk.trimStart()
      if (body.trim()) line.push({ text: body, start, end })
      else if (line.length) line.at(-1)!.text += body
    }
  }
  flush()
  return cues(rows)
}

function syncMap(fragments: unknown[]) {
  const rows: Cue[] = []
  let count = 0
  function read(input: unknown) {
    const { begin, end, lines, children = [] } = record(input)
    const from = sec(begin),
      to = sec(end)
    if (
      ++count > 100000 ||
      !Array.isArray(lines) ||
      !lines.every((l) => typeof l === 'string') ||
      !Array.isArray(children) ||
      !valid(from) ||
      !valid(to) ||
      to < from
    )
      throw Error('Invalid sync map fragment')
    return { cue: { start: from, end: to, text: lines.join(' ').trim() }, children, lines }
  }
  // 多层导出通常是段、句、词。保留句中标点，子级不匹配时只保留整句时钟。
  function append(node: ReturnType<typeof read>, depth: number) {
    if (depth > 8 || node.children.length > 100000 - count) throw Error('Oversized sync map')
    const children = node.children.map(read)
    const { cue, lines } = node
    if (
      children.length &&
      (!cue.text ||
        children.some((c) => c.children.length) ||
        (lines.length > 1 &&
          lines.length === children.length &&
          children.every((c, i) => c.cue.text === lines[i].trim())))
    ) {
      for (const child of children) append(child, depth + 1)
      return
    }
    if (!cue.text) return
    const parts = children.map((c) => c.cue).filter((w) => w.text)
    const words = parts.every((w) => w.start >= cue.start && w.end <= cue.end) ? parts : []
    if (rows.length >= 50000) throw Error('Too many fragments')
    rows.push(wordLine(cue, words))
  }
  for (const item of fragments) append(read(item), 0)
  return cues(rows)
}

export function alignedLyrics(input: unknown) {
  const doc = record(input)
  const payload = Array.isArray(record(doc.data).alignedWords) ? record(doc.data) : doc
  const first = Array.isArray(input) ? record(input[0]) : {}
  const tokens = 'word' in first && 'startS' in first && 'endS' in first ? input : payload.alignedWords
  if (Array.isArray(tokens)) {
    if (tokens.length > 100000) throw Error('Oversized aligned lyrics')
    if (!tokens.length && typeof payload.lrcText === 'string' && /^\[\d+:\d+/m.test(payload.lrcText))
      return { lyric: payload.lrcText }
    return stream(
      tokens.map((item) => {
        const { word, startS, endS } = record(item)
        if (typeof word !== 'string') throw Error('Invalid aligned word')
        return { start: sec(startS), end: sec(endS), text: word }
      }),
      true
    )
  }
  const a = record(doc.alignment ?? doc.normalized_alignment ?? doc)
  const { characters, character_start_times_seconds: starts, character_end_times_seconds: ends } = a
  // 强制对齐用每字一个对象，另附的词数组只是另一种粒度，不能再追加一次。
  if (
    Array.isArray(characters) &&
    characters.length &&
    Array.isArray(a.words) &&
    'text' in record(characters[0])
  ) {
    if (characters.length > 100000) throw Error('Oversized alignment')
    return stream(
      characters.map((raw) => {
        const item = record(raw)
        if (typeof item.text !== 'string') throw Error('Invalid alignment character')
        return { text: item.text, start: sec(item.start), end: sec(item.end) }
      }),
      false
    )
  }
  if (Array.isArray(characters) && (starts != null || ends != null)) {
    if (
      !Array.isArray(starts) ||
      !Array.isArray(ends) ||
      characters.length > 100000 ||
      starts.length !== characters.length ||
      ends.length !== characters.length
    )
      throw Error('Unmatched character timing')
    return stream(
      characters.map((text, i) => ({ text, start: sec(starts[i]), end: sec(ends[i]) })),
      false
    )
  }
  if (Array.isArray(doc.fragments) && doc.fragments.some((f) => Array.isArray(record(f).lines)))
    return syncMap(doc.fragments)
}

// 仅解析独立导出的稀疏标注层。按模型查数据集，忽略音频引用、插件和视图设置。
export function sonicLayer(raw: string) {
  const $ = load(raw, { xml: true })
  const data = $('sv > data')
  const model = data.children('model[type="sparse"]')
  const kind = model.attr('subtype')
  const dimensions = model.attr('dimensions')
  const rate = Number(model.attr('sampleRate'))
  const id = model.attr('dataset')
  const region = dimensions === '3' && kind === 'region'
  if (
    model.length !== 1 ||
    !id ||
    !Number.isFinite(rate) ||
    rate <= 0 ||
    !(region || (dimensions === '1' && !kind) || (dimensions === '2' && kind === 'text'))
  )
    throw Error('Unsupported SVL layer')
  const dataset = data.children('dataset').filter((_, node) => $(node).attr('id') === id)
  const points = dataset.children('point')
  if (dataset.length !== 1 || points.length > 50000) throw Error('Invalid SVL dataset')
  const milliseconds = (frame: number) => {
    const clock = Math.round((frame * 1000) / rate)
    if (!valid(clock) || !Number.isSafeInteger(frame) || frame < 0) throw Error('Invalid SVL frame')
    return clock
  }
  const rows: Cue[] = []
  for (const node of points.toArray()) {
    const point = $(node)
    const text = point
      .attr('label')
      ?.replace(/[\r\n]+/g, ' ')
      .trim()
    if (!text) continue
    const frame = Number(point.attr('frame')?.trim() || NaN)
    const length = region ? Number(point.attr('duration')?.trim() || NaN) : 0
    if (length < 0 || !Number.isSafeInteger(length)) throw Error('Invalid SVL region')
    rows.push({ start: milliseconds(frame), end: length ? milliseconds(frame + length) : NaN, text })
  }
  return cues(rows.sort((a, b) => a.start - b.start))
}

// Keep row recognition identical for ranking candidates and rendering the chosen one.
// Section headings such as [Chorus] are readable text, unlike LRC file metadata.
const metadata =
  /^\s*(?:\[\s*(?:ti|ar|al|au|by|offset|manualoffset|re|ve|length|language|lang|la|kana|kuwo|id|hash|sign|qq|total|ver|version|tool|artist|title|album|author|lyricist|composer|encoder|encoding|key|bpm|awlrc|t_time)\s*[:：][^\]\r\n]*\]\s*)+/i
const invalidClock = /^\s*\[(?:[-+]?[\d?.-]+|NaN|undefined|null):[^\]\r\n]*\]\s*/i

const closers: Record<string, string> = { '[': ']', '［': '］', '【': '】', '<': '>' }

// Normalize only clock tokens. NFKC on the entire lyric would change sung glyphs
// and invalidate character offsets in the word and reading tracks.
export function normalizeLyricTags(raw: string) {
  return raw
    .replace(/(?:\[|［|【|<)[\d０-９:：.,，． \t]{3,36}(?:\]|］|】|>)/g, (tag) => {
      const left = tag[0]
      if (tag.at(-1) !== closers[left] || !/[:：]/.test(tag) || /^\[\d+:\d+(?:[.:]\d+)?\]$/.test(tag)) return tag
      const clock = tag.slice(1, -1).normalize('NFKC').trim().replace(/\s*([:.,])\s*/g, '$1')
      const hours = /^(\d{1,4}):([0-5]\d):([0-5]\d)([.,]\d+)$/.exec(clock)
      const value = hours ? (+hours[1] * 60 + +hours[2]) + ':' + hours[3] + hours[4] : clock
      if (!/^\d+:\d{1,2}(?:[.,:]\d+)?$/.test(value)) return tag
      return (left === '<' ? '<' : '[') + value.replace(',', '.') + (left === '<' ? '>' : ']')
    })
    .replace(/\[[ \t]*offset[ \t]*[:：][ \t]*([+-]?\d+)[ \t]*\]/gi, '[offset:$1]')
}

// Some enhanced LRC exports omit the square line clock. Only an absolute
// timestamp at the start can anchor that row. Relative <offset,duration> cannot.
function wordClockRow(content: string) {
  if (!content.startsWith('<')) return
  const tags = [...content.matchAll(/<(\d{1,7}):([0-5]?\d)(?:\.(\d+))?>/g)]
  if (!tags.length || tags[0].index !== 0) return
  const starts = tags.map(([, m, s, f]) => (+m * 60 + +s) * 1000 + Math.round(Number('0.' + (f || 0)) * 1000))
  if (starts.some((n, i) => i && n < starts[i - 1])) return
  const parts = tags.map((tag, i) => {
    const word = content.slice(tag.index + tag[0].length, tags[i + 1]?.index)
    if (!word) return ''
    const duration = (starts[i + 1] ?? starts[i]) - starts[i]
    return '<' + (starts[i] - starts[0]) + ',' + duration + '>' + word
  })
  return { time: starts[0] / 1000, content: parts.join('') }
}

export function lyricRow(row: string) {
  const times: number[] = []
  let content = row
    .replace(/\[(\d+):(\d+)(?:[.:](\d+))?\]/g, (_, minutes, seconds, fraction) => {
      const time = Number(minutes) * 60 + Number(seconds) + Number('0.' + (fraction || '0'))
      if (Number(seconds) < 60 && Number.isSafeInteger(Math.round(time * 1000))) times.push(time)
      return ''
    })
    .trim()
  const annotation = metadata.test(content)
  if (annotation) content = content.replace(metadata, '')
  if (!times.length) {
    const enhanced = wordClockRow(content)
    if (enhanced) {
      times.push(enhanced.time)
      content = enhanced.content
    }
  }
  if (!times.length)
    content = content
      .replace(invalidClock, '')
      .replace(/^\[\d+,\d+\]/, '')
      .replace(/<[-\d]+,[-\d]+(?:,\d+)?>|\(-?\d+,-?\d+(?:,\d+)?\)|<\d+:\d+(?:\.\d+)?>/g, '')
      .trim()
  const text = content.replace(/<-?\d+,-?\d+>/g, '')
  return { times, content, text, annotation }
}

export function textQuality(text: string) {
  if (
    !text ||
    /[\u0000-\u0008\u000e-\u001f]/.test(text) ||
    /^[\da-f]{64,}$/i.test(text.trim()) ||
    /^\s*(?:<(?:!doctype|html|body|script|head|error|\?xml)\b|(?:https?:)?\/\/)/i.test(text)
  )
    return 0
  let score = 0
  for (const row of normalizeLyricTags(text).split(/\r\n|[\r\n\v\f\u0085\u2028\u2029]/, 50000)) {
    const line = lyricRow(row)
    const visible = line.text.trim()
    if (
      !visible ||
      /^(?:暂无歌词|暂无歌词信息|歌词加载失败|no lyrics(?: available)?|(?:403 )?forbidden|(?:404 )?not found|access denied|bad gateway|internal server error|(?:invalid|corrupt(?:ed)?|malformed)(?: (?:lyrics?|file|data|response))?|(?:service )?unavailable|error|unauthorized|null|undefined)[。.!]?$/i.test(
        visible
      )
    )
      continue
    if (line.times.length && /<-?\d+,-?\d+>\S/.test(line.content)) return 3
    score = Math.max(score, line.times.length ? 2 : 1)
  }
  return score
}

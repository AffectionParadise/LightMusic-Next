// Keep row recognition identical for ranking candidates and rendering the chosen one.
// Section headings such as [Chorus] are readable text, unlike LRC file metadata.
const metadata =
  /^\s*(?:\[(?:ti|ar|al|au|by|offset|manualoffset|re|ve|length|language|lang|kana|kuwo|id|hash|sign|qq|total|ver|tool|artist|title|album|author|lyricist|composer|encoder|encoding|key|bpm):[^\]\r\n]*\]\s*)+/i
const invalidClock = /^\s*\[(?:[-+]?[\d?.-]+|NaN|undefined|null):[^\]\r\n]*\]\s*/i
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
  for (const row of text.split(/\r\n|[\r\n\v\f\u0085\u2028\u2029]/, 50000)) {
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

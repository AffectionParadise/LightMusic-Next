import { ncRead } from '../../integrations/neteaseRead'
import { obj, responseBytes, rowsOf } from '../../media/remote'
import { sourceLyrics } from '../../lyrics/sourceLyrics'

const text = (value: unknown) =>
  typeof value === 'string'
    ? value
        .replace(/[\r\n]+/g, ' ')
        .replace(/\(\d+,\d+,\d+\)/g, '')
        .slice(0, 4096)
    : ''
const ms = (t: unknown): t is number => typeof t === 'number' && Number.isSafeInteger(t) && t >= 0

export function transcript(raw: unknown, seconds: number) {
  const { duration, sents } = obj(raw)
  if (
    !ms(duration) ||
    !duration ||
    duration > 86400000 ||
    (seconds > 0 && Math.abs(seconds * 1000 - duration) > 3000)
  )
    throw Error('duration')
  let last = -1
  const lines: string[] = []
  for (const row of rowsOf(sents).slice(0, 10000)) {
    const { beg, end } = row
    const name = text(row.name)
    if (!name.trim()) continue
    // Explicit times beyond the verified programme belong to a different range.
    if ((ms(beg) && beg >= duration) || (ms(end) && end > duration)) continue
    if (!ms(beg) || !ms(end) || beg < last || beg >= end) {
      lines.push(name)
      continue
    }
    last = beg
    let cursor = beg
    const parts = rowsOf(row.sylls)
    const valid =
      parts.length &&
      parts.length <= 1000 &&
      parts.every((p) => {
        if (!ms(p.beg) || !ms(p.end) || p.beg < cursor || p.end <= p.beg || p.end > end || !text(p.name))
          return false
        cursor = p.end
        return true
      }) &&
      parts.map((p) => text(p.name)).join('') === name
    // A single timed span preserves the full sentence if syllables are incomplete.
    lines.push(
      '[' +
        beg +
        ',' +
        (end - beg) +
        ']' +
        (valid
          ? parts
              .map((p) => '(' + p.beg + ',' + (Number(p.end) - Number(p.beg)) + ',0)' + text(p.name))
              .join('')
          : '(' + beg + ',' + (end - beg) + ',0)' + name)
    )
  }
  if (lines.length) return sourceLyrics(lines.join('\n'), last < 0 ? 'txt' : 'yrc')
}

export async function voice(id: string, seconds: number, signal: AbortSignal) {
  if (!/^[1-9]\d{0,19}$/.test(id)) throw Error('id')
  const data = obj((await ncRead('voice/lyric/get?programId=' + id, signal)).data)
  if (!data.lyricUrl) return
  const url = URL.parse(String(data.lyricUrl))
  if (
    !url ||
    !/^https?:$/.test(url.protocol) ||
    url.port ||
    url.username ||
    url.password ||
    !/^(?:[a-z0-9-]+\.)+music\.126\.net$/.test(url.hostname)
  )
    throw Error('host')
  url.protocol = 'https:'
  const response = await fetch(url.href, { signal, redirect: 'error', credentials: 'omit' })
  const bytes = await responseBytes(response, 2 * 1024 * 1024)
  signal.throwIfAborted()
  return transcript(JSON.parse(bytes.toString('utf8')), seconds)
}

import { load } from 'cheerio'
import type { Local } from '../../../shared/model'
import { sourceLyrics } from '../../lyrics/sourceLyrics'
import { body } from '../../media/remote'

// DurationUtil.formatToLyricTime uses total minutes and at least two decimal
// places. Keep the original fraction to avoid rounding across a second boundary.
function timestamp(value: string) {
  if (value.length > 40 || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return
  const seconds = Math.max(0, Number(value))
  const whole = Math.floor(seconds)
  if (!Number.isSafeInteger(whole)) return
  const digits = seconds > 0 ? value.split('.')[1]?.replace(/0+$/, '') : ''
  const minutes = String(Math.floor(whole / 60)).padStart(2, '0')
  const rest = String(whole % 60).padStart(2, '0')
  return '[' + minutes + ':' + rest + '.' + (digits || '').padEnd(2, '0') + ']'
}

export async function lyrics(t: Local, signal: AbortSignal) {
  const id = String(t.remote?.id || '')
  if (t.video) return
  signal.throwIfAborted()
  // Java leaves an already populated lyric on the recording untouched.
  if (t.lyric?.trim()) return sourceLyrics(t.lyric, undefined, t.translation)
  if (!/^[1-9]\d{0,23}$/.test(id)) return
  const raw = await body('https://www.missevan.com/sound/getdm?soundid=' + id, signal)
  signal.throwIfAborted()
  // The provider sends XML as text/html. Read only timed comments, never page text.
  if (!/^\s*</.test(raw) || /^\s*<(?:!doctype|html|head|body|script|error)\b/i.test(raw)) return
  const $ = load(raw, { xml: { xmlMode: false, recognizeCDATA: true } })
  const lines: string[] = []
  // Match MeMusicInfoReq.fillLyric: cap in response order, before the player sorts by time.
  $('d')
    .slice(0, 300)
    .each((_, element) => {
      const row = $(element)
      const time = timestamp((row.attr('p') || '').split(',', 1)[0].trim())
      if (!time) return
      row.find('br').replaceWith(' ')
      const text = row.text().replace(/\s+/g, ' ').trim()
      if (text && !text.includes('\0')) lines.push(time + text)
    })
  if (lines.length) return sourceLyrics(lines.join('\n') + '\n', 'lrc')
}

import { load } from 'cheerio'
import type { Local } from '../../../shared/model'
import { sourceLyrics } from '../../lyrics/sourceLyrics'
import { body } from '../../media/remote'

// DurationUtil.formatToLyricTime 使用累计分钟和至少两位小数。保留原始小数，避免舍入跨秒。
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
  // 沿用 Java 行为，录音已有歌词时保持原样。
  if (t.lyric?.trim()) return sourceLyrics(t.lyric, undefined, t.translation)
  if (!/^[1-9]\d{0,23}$/.test(id)) return
  const raw = await body('https://www.missevan.com/sound/getdm?soundid=' + id, signal)
  signal.throwIfAborted()
  // 来源以 text/html 发送 XML，仅读取带时评论，忽略页面正文。
  if (!/^\s*</.test(raw) || /^\s*<(?:!doctype|html|head|body|script|error)\b/i.test(raw)) return
  const $ = load(raw, { xml: { xmlMode: false, recognizeCDATA: true } })
  const lines: string[] = []
  // 按 MeMusicInfoReq.fillLyric 的规则在播放器按时间排序前先依响应顺序截取。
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

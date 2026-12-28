import { textQuality } from '../../../core/lyricText'
import type { Local } from '../../../shared/model'
import { sourceLyrics } from '../../lyrics/sourceLyrics'
import { responseBytes } from '../../media/remote'

export async function lyrics(t: Local, signal: AbortSignal) {
  // 只有 Hermit 歌曲使用此数字 ID，视频帖子另用命名空间。
  const id = String(t.remote?.id ?? '')
  if (t.video || !/^[1-9]\d{0,19}$/.test(id)) return
  signal.throwIfAborted()
  const url = 'https://www.chatcyf.com/wp-admin/admin-ajax.php?action=hermit&scope=remote_lyric&id=' + id
  const response = await fetch(url, { signal, redirect: 'error', credentials: 'omit' })
  const raw = (await responseBytes(response, 1000000)).toString('utf8')
  signal.throwIfAborted()
  // Hermit 以 text/html 返回歌词，即使缺歌也可能返回 HTTP 200。
  if (/^\s*(?:[<{]|\[\s*["{])|[\0\uFFFD]/.test(raw)) return
  const quality = textQuality(raw)
  if (quality >= 2) return sourceLyrics(raw, 'lrc')
  // 只有转写的录音保留无时间轴文本，排除 WordPress 单行状态消息和损坏的定时文件。
  if (quality && !/^\s*\[|</m.test(raw) && /[\r\n]/.test(raw.trim())) return sourceLyrics(raw, 'txt')
}

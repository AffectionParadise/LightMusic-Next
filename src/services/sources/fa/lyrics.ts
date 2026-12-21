import { textQuality } from '../../../core/lyricText'
import type { Local } from '../../../shared/model'
import { sourceLyrics } from '../../lyrics/sourceLyrics'
import { responseBytes } from '../../media/remote'

export async function lyrics(t: Local, signal: AbortSignal) {
  // Only Hermit songs have a numeric id. Video posts use a separate namespace.
  const id = String(t.remote?.id ?? '')
  if (t.video || !/^[1-9]\d{0,19}$/.test(id)) return
  signal.throwIfAborted()
  const url = 'https://www.chatcyf.com/wp-admin/admin-ajax.php?action=hermit&scope=remote_lyric&id=' + id
  const response = await fetch(url, { signal, redirect: 'error', credentials: 'omit' })
  const raw = (await responseBytes(response, 1000000)).toString('utf8')
  signal.throwIfAborted()
  // Hermit serves lyrics as text/html and returns HTTP 200 even for missing songs.
  if (/^\s*(?:[<{]|\[\s*["{])|[\0\uFFFD]/.test(raw)) return
  const quality = textQuality(raw)
  if (quality >= 2) return sourceLyrics(raw, 'lrc')
  // Some recordings only have a transcript. Keep it untimed and exclude
  // single-line WordPress status messages and malformed timestamped files.
  if (quality && !/^\s*\[|</m.test(raw) && /[\r\n]/.test(raw.trim())) return sourceLyrics(raw, 'txt')
}

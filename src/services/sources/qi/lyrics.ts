import type { Local } from '../../../shared/model'
import { lyricQuality } from '../../lyrics/decodeLyrics'
import { qiDirectory, qiId } from '../../catalogue/qiDirectory'
import { responseBytes, rowsOf } from '../../media/remote'
import { sourceLyrics } from '../../lyrics/sourceLyrics'

export async function lyrics(t: Local, signal: AbortSignal) {
  const id = String(t.remote?.id || '')
  if (t.video || !/^[a-z0-9_-]{1,120}$/i.test(id)) return
  const TSID = await qiId('song', id, signal)
  const { data } = await qiDirectory('song/info', { TSID }, signal)
  const entry = rowsOf(data).find((row) => String(row.TSID) === TSID)
  if (typeof entry?.lyric !== 'string') return
  const url = URL.parse(entry.lyric)
  if (
    !url ||
    url.hostname !== 'static-qianqian.taihe.com' ||
    url.username ||
    url.password ||
    url.port ||
    !/^https?:$/.test(url.protocol)
  )
    return
  url.protocol = 'https:'
  const res = await fetch(url, { signal, redirect: 'error', credentials: 'omit' })
  const bytes = await responseBytes(res, 4000000)
  signal.throwIfAborted()
  const raw = bytes.toString('utf8').trim()
  if (
    !raw ||
    /^[<{]|^\[\s*["{\]]/.test(raw) ||
    raw.includes('\uFFFD') ||
    raw.includes('\0') ||
    /^(?:(?:403 )?forbidden|(?:404 )?not found|access denied|bad gateway|internal server error|error|unauthorized|null|undefined)$/i.test(
      raw
    )
  )
    return
  const parsed = await sourceLyrics(raw).catch(() => undefined)
  signal.throwIfAborted()
  if (parsed && lyricQuality(parsed)) return parsed
}

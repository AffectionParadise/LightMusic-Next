import { request } from '../../search/sourceSearch'
import { type Local } from '../../../shared/model'
import { clean, obj, rowsOf } from '../../media/remote'
import { textQuality } from '../../../core/lyricText'
import { sourceLyrics, type SourceLyrics } from '../../lyrics/sourceLyrics'

import { numeric, fileHash } from './records'

const normalized = (value: unknown) => clean(value).normalize('NFKC').toLowerCase().replace(/\s/g, '')
function candidates(data: unknown, song: Local) {
  const title = normalized(song.title),
    artist = normalized(song.artist)
  const seen = new Set<string>()
  return rowsOf(obj(data).candidates)
    .slice(0, 80)
    .flatMap((item) => {
      const id = numeric(item.id),
        key = typeof item.accesskey === 'string' ? item.accesskey.trim() : ''
      if (!id || !key || key.length > 512 || seen.has(id)) return []
      const name = normalized(item.song),
        singer = normalized(item.singer)
      const distance =
        song.duration && Number(item.duration) > 0
          ? Math.abs(Number(item.duration) - song.duration * 1000)
          : undefined
      if (distance != null && distance > Math.max(10000, song.duration * 40)) return []
      seen.add(id)
      const score =
        (name && name === title ? 8 : 0) +
        (singer && singer === artist ? 5 : 0) +
        (distance == null ? 0 : distance < 1800 ? 4 : distance < 5000 ? 1 : -3) -
        (/(?:live|伴奏|翻唱|remix|加速|降调)/i.test(name) && name !== title ? 6 : 0)
      return [{ id, key, score }]
    })
    .sort((a, b) => b.score - a.score)
}

export async function lyrics(t: Local, signal: AbortSignal) {
  const hash = fileHash(t.remote?.hash)
  if (!hash) return
  const query = new URLSearchParams({
    ver: '1',
    man: 'yes',
    client: 'pc',
    keyword: t.title,
    hash,
    timelength: String(Math.round(t.duration * 1000))
  })
  const tried = new Set<string>()
  let fallback: SourceLyrics | undefined
  const mix = numeric(t.remote?.kgMixId)
  for (const path of ['search', 'v1/search']) {
    signal.throwIfAborted()
    if (path === 'v1/search') {
      if (!mix || mix !== String(t.remote?.id) || tried.size >= 3) break
      query.set('album_audio_id', mix)
    }
    const result = await request('https://lyrics.kugou.com/' + path + '?' + query, signal).catch(
      (error) => {
        signal.throwIfAborted()
        if (path === 'search' || (error instanceof Error && /HTTP (401|403|429|451)/.test(error.message)))
          throw error
      }
    )
    if (
      [401, 403, 429, 451, 20006, 20010].includes(
        Number(obj(result).errcode || obj(result).error_code || obj(result).code)
      )
    )
      return
    for (const { id, key } of candidates(result, t)) {
      if (tried.size >= 3) return fallback
      if (tried.has(id)) continue
      tried.add(id)
      for (const fmt of ['krc', 'lrc']) {
        signal.throwIfAborted()
        try {
          const params = new URLSearchParams({
            ver: '1',
            client: 'pc',
            fmt,
            charset: 'utf8',
            id,
            accesskey: key
          })
          const data = await request(
            'https://lyrics.kugou.com/download?' + params,
            AbortSignal.any([signal, AbortSignal.timeout(2800)])
          )
          signal.throwIfAborted()
          const text = obj(data).content
          if (typeof text !== 'string' || !text || text.length >= 4000000) continue
          const bytes = Buffer.from(text, 'base64')
          const parsed = await sourceLyrics(
            bytes,
            bytes.subarray(0, 4).toString('ascii') === 'krc1' ? 'krc' : undefined
          )
          if (textQuality(parsed.lyric) >= 2) return parsed
          fallback ??= parsed
        } catch (error) {
          signal.throwIfAborted()
          if (error instanceof Error && /HTTP (401|403|429|451)/.test(error.message)) throw error
        }
      }
      // A different recording candidate must not replace a matched lyric.
      if (fallback) return fallback
    }
  }
}

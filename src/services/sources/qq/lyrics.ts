import { type Local } from '../../../shared/model'
import { qqDetail, qqNumber, RecordingMismatch } from '../../catalogue/qqTracks'
import { body } from '../../media/remote'
import { sourceLyrics } from '../../lyrics/sourceLyrics'
import { qqRequest, type Row } from '../../catalogue/catalogue'
import { qqDocuments, qrcDocument } from '../../lyrics/lyricFormats'

export async function lyrics(t: Local, signal: AbortSignal) {
  const id = String(t.remote?.id || t.remote?.songId || '')
  let expected = qqNumber(t.remote?.songId) ?? qqNumber(id)
  if (t.video || !/^[a-z0-9_-]{1,120}$/i.test(id)) return
  const timedSignal = AbortSignal.any([signal, AbortSignal.timeout(3300)])
  try {
    const { track } = await qqDetail(id, timedSignal, expected)
    expected = qqNumber(track.id) ?? expected
    const musicId = String(expected)
    if (/^\d+$/.test(musicId)) {
      const xml = await body(
        'https://c.y.qq.com/qqmusic/fcgi-bin/lyric_download.fcg?version=15&miniversion=82&lrctype=4&musicid=' +
          musicId,
        timedSignal
      )
      const { main, translation, roman } = await qqDocuments(xml)
      const result = await sourceLyrics(main, undefined, translation, roman)
      if (/\[\d+:\d+/.test(result.lyric)) return result
    }
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof RecordingMismatch) throw error
  }
  const data = await qqRequest(
    'music.musichallSong.PlayLyricInfo',
    'GetPlayLyricInfo',
    { ...(qqNumber(id) ? { songId: Number(id) } : { songMID: id }), trans: 1, roma: 1 },
    signal
  )
  if (
    (expected && data.songID != null && qqNumber(data.songID) !== expected) ||
    (data.songMID != null && !qqNumber(id) && data.songMID !== id)
  )
    throw new RecordingMismatch()
  const text = async (k: keyof Row) => {
    const raw = data[k]
    if (typeof raw !== 'string' || raw.length > 4000000) return
    if (Number(data.crypt) === 1 && /^[a-f0-9]+$/i.test(raw)) return qrcDocument(raw).catch(() => undefined)
    const s = Buffer.from(raw, 'base64').toString('utf8')
    if (/\[\d+:\d+/.test(s)) return s
  }
  const [lyric, trans, roma] = await Promise.all([text('lyric'), text('trans'), text('roma')])
  signal.throwIfAborted()
  if (lyric) return sourceLyrics(lyric, undefined, trans, roma)
}

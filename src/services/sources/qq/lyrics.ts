import { type Local } from '../../../shared/model'
import { body, field } from '../../media/remote'
import { sourceLyrics } from '../../lyrics/sourceLyrics'
import { qqRequest, type Row } from '../../catalogue/catalogue'
import { qqDocuments } from '../../lyrics/lyricFormats'

export async function lyrics(t: Local, signal: AbortSignal) {
  const id = String(t.remote?.id)
  if (t.video || !/^[a-z0-9_-]{1,120}$/i.test(id)) return
  const timedSignal = AbortSignal.any([signal, AbortSignal.timeout(3300)])
  try {
    const song = await qqRequest(
      'music.pf_song_detail_svr',
      'get_song_detail_yqq',
      { song_mid: id },
      timedSignal
    )
    const musicId = String(field(song, 'track_info', 'id'))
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
  } catch {
    signal.throwIfAborted()
  }
  const data = await qqRequest(
    'music.musichallSong.PlayLyricInfo',
    'GetPlayLyricInfo',
    { songMID: id, trans: 1, roma: 1 },
    signal
  )
  const text = (k: keyof Row) => {
    const raw = data[k]
    if (typeof raw !== 'string' || raw.length > 4000000) return
    const s = Buffer.from(raw, 'base64').toString('utf8')
    if (/\[\d+:\d+/.test(s)) return s
  }
  const lyric = text('lyric')
  if (lyric) return sourceLyrics(lyric, undefined, text('trans'), text('roma'))
}

import { request } from '../../search/sourceSearch'
import { type Local } from '../../../shared/model'
import { obj, rowsOf } from '../../media/remote'
import { sourceLyrics } from '../../lyrics/sourceLyrics'

export async function lyrics(t: Local, signal: AbortSignal) {
  if (/^[a-f0-9]{32}$/i.test(String(t.remote?.hash))) {
    const sig = signal
    const r = await request(
      'https://lyrics.kugou.com/search?ver=1&man=yes&client=pc&keyword=' +
        encodeURIComponent(t.title) +
        '&hash=' +
        t.remote?.hash +
        '&timelength=' +
        Math.round(t.duration * 1000),
      sig
    )
    const item = rowsOf(obj(r).candidates)[0]
    if (!item?.id || !item.accesskey) return
    const download = async (fmt: 'krc' | 'lrc') => {
      const data = await request(
        'https://lyrics.kugou.com/download?ver=1&client=pc&fmt=' +
          fmt +
          '&charset=utf8&id=' +
          encodeURIComponent(String(item.id)) +
          '&accesskey=' +
          encodeURIComponent(String(item.accesskey)),
        fmt === 'krc' ? AbortSignal.any([sig, AbortSignal.timeout(2800)]) : sig
      )
      const text = obj(data).content
      if (typeof text === 'string' && text.length < 4000000) {
        const bytes = Buffer.from(text, 'base64')
        if (bytes.subarray(0, 4).toString('ascii') === 'krc1') return sourceLyrics(bytes, 'krc')
        return sourceLyrics(bytes)
      }
    }
    const krc = await download('krc').catch(() => undefined)
    if (krc && /\[\d+:\d+/.test(krc.lyric)) return krc
    sig.throwIfAborted()
    return download('lrc')
  }
}

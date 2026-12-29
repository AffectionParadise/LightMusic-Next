import { readFetch, withAccountReads } from '../integrations/accountReads'
import { forum, playerTrack } from '../catalogue/forum'
import { request } from '../search/sourceSearch'
import { mediaHost, NotAvailable, validatedUrl, type Purpose } from '../media/mediaPolicy'
import { obj, field, responseBytes } from '../media/remote'
import { sourceManifest } from '../../shared/sources'
import type { Local } from '../../shared/model'
export async function playbackTarget(
  t: Local,
  signal: AbortSignal,
  purpose: Purpose
): Promise<{ track: Local; direct?: string }> {
  const info = await forum(t, signal, purpose === 'download')
  if (purpose === 'download' && info.forbidDownload) throw new NotAvailable('audio-download')
  if (info.direct) return { track: t, direct: validatedUrl(info.direct) }
  const target = playerTrack(t, info)
  if (!target || !sourceManifest(target.source)) throw new NotAvailable()
  return { track: target }
}

// GgPlayer 的公开解析结果用 Base64 包装 ROT13 文本。仅采用明确声明的单首酷我曲目，禁止执行页面脚本或转发帖子中的任意字段、请求头和主机名。
export async function ggRecording(t: Local, id: string, signal: AbortSignal) {
  if (t.source !== 'GG' || !/^[1-9]\d{0,19}$/.test(id)) return
  const info = await forum(t, signal)
  if (!info.musicTag || info.player?.source !== 'KW' || info.player.id !== id) return
  try {
    const response = await withAccountReads('GG', () => readFetch('https://www.gggmusic.com/plugin/clih_music/api/parse_music.php', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Referer: 'https://www.gggmusic.com/thread-' + t.remote?.id + '.htm'
      },
      body: JSON.stringify([{ type: 'kuwo', id: info.musicTag }]),
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      credentials: 'omit',
      redirect: 'error'
    }))
    const reply = obj(JSON.parse((await responseBytes(response, 65536)).toString('utf8')))
    if (String(reply.code) !== '0' || !Array.isArray(reply.data) || reply.data.length !== 1) return
    const item = obj(reply.data[0])
    if (typeof item.url !== 'string' || item.url.length > 8192) return
    const clean = (x: unknown) =>
      String(x ?? '')
        .replace(/\s+/g, '')
        .toLowerCase()
    if (clean(item.title) !== clean(t.title) || clean(item.author) !== clean(t.artist)) return
    const text = /^https?:/.test(item.url)
      ? item.url
      : Buffer.from(item.url, 'base64')
          .toString('utf8')
          .replace(/[A-Za-z]/g, (c) =>
            String.fromCharCode(c.charCodeAt(0) + (c.toLowerCase() < 'n' ? 13 : -13))
          )
    const url = validatedUrl(text)
    if (!mediaHost('KW', new URL(url)) || url.includes('/n2/73/84/3759149332.mp3')) return
    return url
  } catch {
    signal.throwIfAborted()
    return
  }
}

// 旧媒体响应可能缺少录音 ID，需交叉核对身份，禁止根据歌词目录推断下载权限。
export async function checkEmbeddedRecording(target: Local, signal: AbortSignal) {
  const id = String(target.remote?.id)
  const data = await request('https://m.kuwo.cn/newh5/singles/songinfoandlrc?musicId=' + id, signal)
  const meta = obj(field(data, 'data', 'songinfo'))
  if (String(meta.id) !== id) throw new NotAvailable()
}

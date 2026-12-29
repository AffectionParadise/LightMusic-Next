import { readAccount, readFetch } from '../../integrations/accountReads'
import {
  allowed,
  hasTrialMarker,
  checkAccess,
  checkAudioAccess,
  checkAudioAddress,
  NotAvailable,
  validatedUrl,
  type Purpose
} from '../../media/mediaPolicy'
import { type PlaybackRequest } from '../contract'
import { json, obj, rowsOf, responseBytes } from '../../media/remote'
import { get } from '../../catalogue/catalogue'

async function lizhiMedia(
  video: boolean,
  id: string,
  purpose: Purpose,
  signal: AbortSignal,
  songDuration: number,
  confirmRecording?: PlaybackRequest['confirmRecording']
) {
  // 两次调用共用同一会话，重新请求标准免费版本。
  const root = 'https://www.lizhinb.com/api/v1/'
  const path = video ? 'video/play' : 'music/play'
  let payload: Record<string, unknown>
  if (video) {
    const episode = rowsOf((await get(root + 'videos/' + encodeURIComponent(id), signal)).episodes)[0]
    allowed(
      episode &&
        Number.isSafeInteger(episode.id) &&
        Number(episode.id) > 0 &&
        Array.isArray(episode.lines) &&
        episode.lines.includes('free')
    )
    checkAccess(episode, purpose)
    payload = { episodeId: episode.id, line: 'free' }
  } else {
    allowed(/^\d{1,16}$/.test(id) && Number.isSafeInteger(Number(id)))
    payload = { trackId: Number(id), quality: 'standard', compact: true }
  }
  const session = await readFetch(root + 'music/session', { signal, redirect: 'manual' })
  const info = obj(json((await responseBytes(session)).toString('utf8')))
  checkAccess(info, purpose)
  checkAccess(obj(info.capabilities), purpose)
  allowed(video || (Array.isArray(info.qualities) && info.qualities.includes('standard')))
  allowed(typeof info.csrf === 'string' && !!info.csrf && info.csrf.length <= 2048)
  // Cookie 由已验证的 Electron 分区管理，已有会话时接口可能不再发送 Set-Cookie。
  const signed = !!readAccount('LZ')
  const cookies = signed ? [] : session.headers.getSetCookie().flatMap((raw) => {
    const [pair, ...attrs] = raw.split(/;\s*/)
    if (!/^[\w.-]+=[^;\s]+$/.test(pair)) return []
    for (const attr of attrs) {
      const j = attr.indexOf('='),
        key = attr.slice(0, j).toLowerCase(),
        value = attr.slice(j + 1)
      if (key === 'domain' && !/^(?:\.)?(?:www\.)?lizhinb\.com$/i.test(value)) return []
      if (key === 'path' && !new URL(root + path).pathname.startsWith(value)) return []
      if (key === 'max-age' && Number(value) <= 0) return []
    }
    return [pair]
  })
  allowed(signed || cookies.length)
  const reply = await readFetch(root + path, {
    signal,
    method: 'POST',
    redirect: 'manual',
    body: JSON.stringify(payload),
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(!signed && { Cookie: cookies.join('; ') }),
      'X-CSRF-TOKEN': info.csrf
    }
  })
  // 目录中标为免费的条目仍可能要求登录。
  if (video && (reply.status === 401 || reply.status === 403)) {
    const reason = await responseBytes(new Response(reply.body), 16384)
      .then((b) => String(obj(json(b.toString('utf8'))).message || ''))
      .catch(() => '')
    if (reply.status === 401 || /登录|log\s*in|sign\s*in/i.test(reason)) throw new NotAvailable('login')
    throw Error('HTTP ' + reply.status)
  }
  const data = obj(json((await responseBytes(reply)).toString('utf8')))
  if (!video && data.trackId != null) allowed(String(data.trackId) === id)
  if (video && data.episodeId != null) allowed(String(data.episodeId) === String(payload.episodeId))
  if (video) checkAccess(data, purpose)
  else {
    checkAudioAccess(purpose, data)
    if (String(data.trackId) === id) checkAudioAddress(purpose, data.url)
  }
  allowed(
    !hasTrialMarker(data.preview) &&
      !hasTrialMarker(data.trial) &&
      typeof data.url === 'string' &&
      data.url.startsWith('https://')
  )
  if (!video && purpose === 'play' && String(data.trackId) === id)
    confirmRecording?.(songDuration, info, obj(info.capabilities), data)
  return validatedUrl(data.url)
}

export async function media({ song, id, purpose, signal, confirmRecording }: PlaybackRequest) {
  return lizhiMedia(!!song.video, id, purpose, signal, song.duration, confirmRecording)
}

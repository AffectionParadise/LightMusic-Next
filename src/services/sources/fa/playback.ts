import { readAccount } from '../../integrations/accountReads'
import { allowed, checkAudioAccess, checkAudioAddress, validatedUrl } from '../../media/mediaPolicy'
import { type Link, type PlaybackRequest } from '../contract'
import { body } from '../../media/remote'
import { radioTrack } from '../../media/mediaRequests'

export async function media({ song, id, purpose, signal, confirmRecording }: PlaybackRequest) {
  if (!song.video) {
    const track = await radioTrack(id, signal)
    allowed(track)
    checkAudioAccess(purpose, track)
    checkAudioAddress(purpose, track.url)
    if (purpose === 'play' && String(track.id) === id) confirmRecording?.(song.duration, track)
    return validatedUrl(track.url)
  }
  allowed(song.video && /^\d+$/.test(id))
  const { load } = await import('cheerio')
  const $ = load(await body('https://www.chatcyf.com/topics/' + id + '/', signal))
  if (purpose === 'download') allowed(!/nodownload/i.test($('video').attr('controlslist') || ''))
  return validatedUrl($('video source[src], video[src]').first().attr('src'))
}

export async function link({ song: t }: PlaybackRequest): Promise<Link | undefined> {
  // 数字目录项可用当前会话刷新，静态 HTML 以本地网址摘要代替平台 ID。
  if (readAccount('FA') && /^\d+$/.test(String(t.remote?.id))) return
  if (
    !t.video &&
    /^https:\/\/(?:(?:www|67373)\.)?chatcyf\.com\/[\w%./-]+\.mp3$/i.test(String(t.remote?.url))
  ) {
    return { url: String(t.remote?.url), format: '' }
  }
}

import { net } from 'electron'
import { avatarHeaders } from '../shared/picture'

// 调用方提供已登记封面候选并控制超时及字节上限。部分酷我 CDN 地址在 Node 超时，
// 但经 Chromium 网络栈可访问。
export function fetchArtwork(url: string, signal: AbortSignal) {
  const options = { signal, redirect: 'error', credentials: 'omit' } as const
  if (/^https:\/\/(?:img[1-4]?|star)\.kuwo\.cn\/(?:star|wmvpic)\//i.test(url))
    return net.fetch(url, options)
  return fetch(url, { ...options, headers: avatarHeaders(url) })
}

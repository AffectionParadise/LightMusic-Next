import { net } from 'electron'
import { avatarHeaders } from '../shared/picture'

// Callers supply a registered artwork candidate and own its timeout and byte limit.
// Some Kuwo CDN addresses time out in Node but resolve over Chromium's network stack.
export function fetchArtwork(url: string, signal: AbortSignal) {
  const options = { signal, redirect: 'error', credentials: 'omit' } as const
  if (/^https:\/\/(?:img[1-4]?|star)\.kuwo\.cn\/(?:star|wmvpic)\//i.test(url))
    return net.fetch(url, options)
  return fetch(url, { ...options, headers: avatarHeaders(url) })
}

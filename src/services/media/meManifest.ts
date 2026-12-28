import { checkMediaPath, mediaHost, NotAvailable } from './mediaSources'

type Kind = 'aac' | 'mp3' | 'ts' | 'init' | 'm4s'
type ByteRange = { start: number; end: number; total?: number }
export type Part = { url: string; kind: Kind; duration: number; range?: ByteRange }
export type AudioList = { parts: Part[]; sequence: number; target: number }
export type Choice = { url: string; format: string; playlist?: AudioList; backups?: string[]; dash?: boolean }
export const mime = { mp3: 'audio/mpeg', aac: 'audio/aac', ts: 'video/mp2t', init: 'audio/mp4', m4s: 'audio/mp4' }
export const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }

export function address(raw: string, base: string) {
  const u = URL.parse(raw, base)
  if (!u || u.href.length > 4096 || u.hash || !mediaHost('ME', u)) throw new NotAvailable()
  checkMediaPath(u)
  return u
}

function partRange(value: string, url: string, previous?: Part): ByteRange {
  const match = /^(\d{1,9})(?:@(\d{1,16}))?$/.exec(value)
  if (!match) throw new NotAvailable('playlist')
  const size = Number(match[1])
  // 省略偏移量仅表示延续同一资源的上一媒体段。
  const start =
    match[2] != null
      ? Number(match[2])
      : previous?.url === url && previous.kind !== 'init' && previous.range
        ? previous.range.end + 1
        : NaN
  const end = start + size - 1
  if (!size || size > 16 * 1024 * 1024 || !Number.isSafeInteger(start) || !Number.isSafeInteger(end))
    throw new NotAvailable('playlist')
  return { start, end }
}

function protectedDirective(line: string) {
  return /^#EXT-X-(?:SESSION-)?KEY:/i.test(line) && line.toUpperCase() !== '#EXT-X-KEY:METHOD=NONE'
}

// 长节目清单可能达到数 MiB，即使服务器忽略 Range 也要检测保护状态，避免缓存整份受保护清单。
export async function manifestText(response: Response) {
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw Error('HTTP ' + response.status)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const limit = 1024 * 1024
  let text = '',
    bytes = 0,
    pending = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return text + decoder.decode()
      const chunk = decoder.decode(value.subarray(0, limit - bytes), { stream: true })
      const lines = (pending + chunk).split('\n')
      pending = lines.pop()!
      if (lines.some((line) => protectedDirective(line.trim()))) throw new NotAvailable('protected')
      bytes += value.byteLength
      if (bytes > limit) throw Error('size')
      text += chunk
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

// 仅重建有终点的点播音频列表，禁止将远程指令、密钥、主机、签名查询串或用户网址传给渲染进程。
export function audioList(text: string, base: string, seconds: number): AudioList {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((line) => line && (!line.startsWith('#') || /^#EXT/i.test(line)))
  if (lines.shift() !== '#EXTM3U') throw new NotAvailable('playlist')
  if (lines.some(protectedDirective)) throw new NotAvailable('protected')
  if (lines.pop() !== '#EXT-X-ENDLIST') throw new NotAvailable('playlist')
  const parts: Part[] = []
  let span: string | undefined
  let sequence = 0,
    target = 0,
    pending = 0,
    duration = 0
  for (const line of lines) {
    if (
      line === '#EXT-X-KEY:METHOD=NONE' ||
      /^#EXT-X-(VERSION:\d{1,3}|PLAYLIST-TYPE:VOD|INDEPENDENT-SEGMENTS)$/.test(line)
    )
      continue
    if (/^#EXT-X-MEDIA-SEQUENCE:\d{1,12}$/.test(line) && !parts.length && !pending) {
      sequence = Number(line.split(':')[1])
      continue
    }
    if (/^#EXT-X-TARGETDURATION:\d{1,5}$/.test(line) && !parts.length && !pending) {
      target = Number(line.split(':')[1])
      continue
    }
    const map = /^#EXT-X-MAP:URI="([^"]+)"(?:,BYTERANGE="([^"]+)")?$/.exec(line)
    if (map && !parts.length && !pending) {
      const u = address(map[1], base)
      if (!/\.(mp4|m4a|m4s)$/i.test(u.pathname)) throw new NotAvailable('playlist')
      const range = map[2] ? partRange(map[2], u.href) : undefined
      parts.push({ url: u.href, kind: 'init', duration: 0, range })
      continue
    }
    // RFC 8216bis 的码率提示描述后续媒体，不改变资源地址、范围、初始化或加密状态。
    if (/^#EXT-X-BITRATE:\d{1,9}$/.test(line)) continue
    const d = /^#EXTINF:(\d{1,4}(?:\.\d{1,18})?),.*$/.exec(line)
    if (d && !pending) {
      pending = Number(d[1])
      continue
    }
    if (pending && !span && line.startsWith('#EXT-X-BYTERANGE:')) {
      span = line.slice('#EXT-X-BYTERANGE:'.length)
      if (!span) throw new NotAvailable('playlist')
      continue
    }
    if (!pending || line.startsWith('#') || parts.length >= 3000) throw new NotAvailable('playlist')
    const u = address(line, base)
    const range = span ? partRange(span, u.href, parts.at(-1)) : undefined
    span = undefined
    const kind =
      range && parts[0]?.kind === 'init' && /\.(mp4|m4a)$/i.test(u.pathname)
        ? 'm4s'
        : (u.pathname.toLowerCase().match(/\.(aac|mp3|ts|m4s)$/)?.[1] as Kind | undefined)
    if (
      !kind ||
      (kind === 'm4s') !== (parts[0]?.kind === 'init') ||
      (parts.length && kind !== 'm4s' && parts[0].kind !== kind)
    )
      throw new NotAvailable('playlist')
    parts.push({ url: u.href, kind, duration: pending, range })
    duration += pending
    target = Math.max(target, Math.ceil(pending))
    pending = 0
  }
  if (pending || !duration || !target || duration < seconds - Math.max(3, seconds * 0.02))
    throw new NotAvailable('playlist')
  return { parts, sequence, target }
}

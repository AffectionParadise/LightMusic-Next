import { readKey, withAccountReads } from '../../integrations/accountReads'
import { randomUUID } from 'node:crypto'
import type { Local } from '../../../shared/model'
import { replayResponse } from './replay'
import { isXmLive, replayId } from '../../../shared/ximalaya'
import { obj, responseBytes } from '../../media/remote'
import { station } from './fm'

const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }
type Segment = { url: string; expires: number; key: string; sequence: number }
const segments = new Map<string, Segment>()
const streams = new Map<string, { url: string; expires: number }>()

function endpoint(value: unknown, playlist: boolean, base?: string) {
  if (typeof value !== 'string' || value.length > 4096 || /[\s\\]/.test(value)) throw Error('schema')
  const u = URL.parse(value, base)
  if (
    !u ||
    u.port ||
    u.hash ||
    u.username ||
    u.password ||
    !/^https?:$/.test(u.protocol) ||
    !(playlist
      ? u.hostname === 'live.ximalaya.com' && u.pathname.endsWith('.m3u8')
      : ['broadcast.tx.xmcdn.com', 'live.ximalaya.com'].includes(u.hostname) && u.pathname.endsWith('.ts'))
  )
    throw Error('host')
  u.protocol = 'https:'
  return u.href
}

// 仅转发简单的未加密直播 TS 列表，禁止通过渲染进程收发来源网址、密钥或嵌套清单。
export function liveManifest(text: string, base: string, key: string, session: string) {
  const lines = text.trim().split(/\r?\n/)
  if (lines.shift() !== '#EXTM3U' || lines.length > 240) throw Error('schema')
  const out = ['#EXTM3U']
  const pending = new Map<string, Segment>()
  // 相邻直播窗口有重叠，hls.js 要求重叠序号使用完全相同的 URI，即使 CDN 查询参数已变。
  const existing = new Map<number, string>()
  for (const [token, t] of segments)
    if (t.key === key && t.expires > Date.now()) existing.set(t.sequence, token)
  let expect = false,
    sequence = -1
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    if (
      /^#EXT-X-(?:VERSION|TARGETDURATION|MEDIA-SEQUENCE):\d+$/.test(line) ||
      line === '#EXT-X-DISCONTINUITY'
    ) {
      if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
        if (sequence !== -1) throw Error('schema')
        sequence = Number(line.split(':')[1])
      }
      out.push(line)
    } else if (!expect && /^#EXTINF:\d+(?:\.\d+)?,?$/.test(line)) {
      expect = true
      out.push(line)
    } else {
      if (!expect || line.startsWith('#')) throw Error('schema')
      const url = endpoint(line, false, base)
      if (sequence < 0 || !Number.isSafeInteger(sequence)) throw Error('schema')
      const token = existing.get(sequence) ?? randomUUID() + '.ts'
      pending.set(token, { key, url, sequence: sequence++, expires: Date.now() + 120000 })
      out.push(token + '?session=' + encodeURIComponent(session))
      expect = false
    }
  }
  if (!pending.size || expect) throw Error('schema')
  for (const [token, t] of segments) if (t.expires <= Date.now()) segments.delete(token)
  for (const [token, t] of pending) segments.set(token, t)
  while (segments.size > 512) segments.delete(segments.keys().next().value!)
  return out.join('\n') + '\n'
}

export async function liveResponse(t: Local, token: string, session: string, signal: AbortSignal) {
  return withAccountReads('XM', () => streamResponse(t, token, session, signal))
}

async function streamResponse(t: Local, token: string, session: string, signal: AbortSignal) {
  if (t.source === 'XM' && !t.path && !t.video && t.remote && replayId.test(String(t.remote.id)))
    return replayResponse(String(t.remote.id), token, session, signal)
  if (!isXmLive(t) || !t.remote || t.path || t.video || !/^\d{1,18}$/.test(session)) throw Error('id')
  const key = readKey('XM', t.id + ':' + session)
  const index = token === 'index.m3u8'
  const request = async (url: string, limit: number) =>
    responseBytes(await fetch(url, { signal, redirect: 'error', cache: 'no-store' }), limit)
  try {
    if (index) {
      let stream = streams.get(key)
      if (!stream || stream.expires <= Date.now()) {
        const data = await station(String(t.remote.id), signal)
        stream = { url: endpoint(obj(data.playUrl).ts64, true), expires: Date.now() + 60000 }
        streams.set(key, stream)
        while (streams.size > 8) streams.delete(streams.keys().next().value!)
      }
      const list = (await request(stream.url, 65536)).toString('utf8')
      return new Response(liveManifest(list, stream.url, key, session), {
        headers: { ...headers, 'Content-Type': 'application/vnd.apple.mpegurl' }
      })
    }
    const seg = segments.get(token)
    if (!seg || seg.key !== key || seg.expires <= Date.now()) throw Error('id')
    const bytes = await request(seg.url, 2 * 1024 * 1024)
    if (bytes[0] !== 0x47 || bytes[188] !== 0x47 || bytes[376] !== 0x47) throw Error('media')
    return new Response(new Uint8Array(bytes), { headers: { ...headers, 'Content-Type': 'video/mp2t' } })
  } catch (error) {
    if (!signal.aborted) streams.delete(key)
    throw error
  }
}

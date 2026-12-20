import { responseBytes } from '../../media/remote'

type Part = { url: string; seconds: number }

// Future slots also have URLs; match the Beijing schedule, not just a nonempty field.
export function broadcastSlot(
  value: unknown,
  id: string,
  day: number,
  start: string,
  end: string,
  now: number
) {
  if (typeof value !== 'string' || value.length > 512 || day > 1) return
  const u = URL.parse(value)
  if (
    !u ||
    !/^https?:$/.test(u.protocol) ||
    u.host !== 'live.ximalaya.com' ||
    u.username ||
    u.password ||
    u.hash ||
    u.searchParams.size !== 2 ||
    !['24', '64'].some(
      (rate) => u.pathname === '/radio-first-page-app/history/' + id + '/' + rate + '.m3u8'
    )
  )
    return
  const a = Number(u.searchParams.get('start'))
  const b = Number(u.searchParams.get('end'))
  const midnight = Math.floor((now + 28800000) / 86400000 + day - 1) * 86400000 - 28800000
  const stamp = (text: string) => midnight + (Number(text.slice(0, 2)) * 60 + Number(text.slice(3))) * 60000
  if (a !== stamp(start) || b !== stamp(end === '00:00' ? '24:00' : end) || b > now || b <= a) return
  u.protocol = 'https:'
  return { id: 'fm_back_' + id + '_' + a + '_' + b, url: u.href }
}

export function parseAacList(text: string, stationId: string, vod: boolean) {
  const lines = text.trim().split(/\r?\n/)
  if (lines.shift() !== '#EXTM3U' || lines.length > (vod ? 26000 : 128)) throw Error('schema')
  if (vod && lines.pop() !== '#EXT-X-ENDLIST') throw Error('incomplete')
  const parts: Part[] = []
  let sequence = -1,
    seconds = 0
  for (const line of lines) {
    if (!line || /^#EXT-X-(VERSION|TARGETDURATION):\d+$/.test(line)) continue
    if (vod && line === '#EXT-X-PLAYLIST-TYPE:VOD') continue
    if (!parts.length && sequence < 0 && /^#EXT-X-MEDIA-SEQUENCE:\d{1,14}$/.test(line)) {
      sequence = Number(line.split(':')[1])
      continue
    }
    if (!seconds && /^#EXTINF:\d+(\.\d+)?,?$/.test(line)) {
      seconds = parseFloat(line.slice(8))
      if (seconds <= 0 || seconds > 30) throw Error('duration')
      continue
    }
    const u = URL.parse(line)
    if (
      !seconds ||
      !u ||
      u.protocol !== 'https:' ||
      u.host !== 'broadcast.tx.xmcdn.com' ||
      u.username ||
      u.password ||
      u.hash ||
      line.length > 1536 ||
      !u.pathname.startsWith('/live/' + stationId + '_') ||
      !/^\/live\/[\w-]+\.aac$/.test(u.pathname)
    )
      throw Error('segment')
    parts.push({ seconds, url: u.href })
    seconds = 0
  }
  if (seconds || !parts.length || (!vod && sequence < 0)) throw Error('empty')
  return { sequence, parts }
}

export async function aacList(url: string, id: string, vod: boolean, signal: AbortSignal) {
  const res = await fetch(url, { signal, redirect: 'error', cache: 'no-store' })
  return parseAacList((await responseBytes(res, vod ? 3 * 1024 * 1024 : 65536)).toString(), id, vod)
}

export function validateAdts(data: Buffer) {
  for (let i = 0; i < data.length;) {
    if (i + 7 > data.length || data[i] !== 255 || (data[i + 1] & 246) !== 240) throw Error('aac')
    const n = ((data[i + 3] & 3) << 11) + (data[i + 4] << 3) + (data[i + 5] >> 5)
    if (n <= 7 || i + n > data.length) throw Error('aac')
    i += n
  }
  if (!data.length) throw Error('aac')
  return data
}

export async function aacPart(part: Part, signal: AbortSignal) {
  const res = await fetch(part.url, { signal, redirect: 'error', cache: 'no-store' })
  return validateAdts(await responseBytes(res, 512 * 1024))
}

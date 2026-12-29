import { readKey } from '../../integrations/accountReads'
import { replayId } from '../../../shared/ximalaya'
import { replaySchedule } from './fm'
import { aacList, aacPart } from './aac'

const history = new Map<string, { parts: Awaited<ReturnType<typeof aacList>>['parts']; expires: number }>()

export async function replayResponse(key: string, token: string, session: string, signal: AbortSignal) {
  const m = replayId.exec(key)
  if (!m || !/^\d{1,18}$/.test(session) || !/^(index\.m3u8|\d{1,5}\.aac)$/.test(token)) throw Error('id')
  const snapshot = readKey('XM', key)
  let row = history.get(snapshot)
  if (!row || row.expires < Date.now()) {
    const { slot } = await replaySchedule(key, signal)
    const { parts } = await aacList(slot.url, m[1], true, signal)
    const total = parts.reduce((sum, p) => sum + p.seconds, 0)
    if (Math.abs(total - (Number(m[3]) - Number(m[2])) / 1000) > 15) throw Error('duration')
    row = { parts, expires: Date.now() + 600000 }
    history.set(snapshot, row)
    if (history.size > 4) history.delete(history.keys().next().value!)
  }
  const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }
  if (token === 'index.m3u8') {
    const list = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-PLAYLIST-TYPE:VOD',
      '#EXT-X-TARGETDURATION:' + Math.ceil(Math.max(...row.parts.map((p) => p.seconds))),
      '#EXT-X-MEDIA-SEQUENCE:0'
    ]
    row.parts.forEach((p, i) => list.push('#EXTINF:' + p.seconds + ',', i + '.aac?session=' + session))
    list.push('#EXT-X-ENDLIST', '')
    return new Response(list.join('\n'), {
      headers: { ...headers, 'Content-Type': 'application/vnd.apple.mpegurl' }
    })
  }
  const part = row.parts[parseInt(token, 10)]
  if (!part) throw Error('id')
  return new Response(new Uint8Array(await aacPart(part, signal)), {
    headers: { ...headers, 'Content-Type': 'audio/aac' }
  })
}

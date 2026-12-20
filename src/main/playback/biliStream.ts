import { randomUUID } from 'node:crypto'
import type { Local } from '../../shared/model'
import { biliQn, dashTier, type BiliDelivery } from '../../shared/bili'
import { sourceAdapter } from '../../services/sources/registry'
import { openDash, dashPart, type DashPlan, type DashIndex } from '../../services/media/biliDash'
import { NotAvailable } from '../../services/media/mediaPolicy'

type Session = {
  id: string
  remote: unknown
  session: string
  plan: DashPlan
  indexes: Map<string, DashIndex>
  used: number
  reported?: number
}
const sessions = new Map<string, Session>()
const playlist = 'application/vnd.apple.mpegurl'
function respond(body: string | Buffer | null, status = 200, mime = playlist) {
  return new Response(typeof body === 'string' || body === null ? body : new Uint8Array(body), {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'Content-Type': mime
    }
  })
}

// Hls.js consumes the original fragmented MP4 bytes. Only opaque identifiers,
// never a CDN address or a client-selected byte range, cross the process boundary.
export async function biliStream(
  t: Local,
  token: string,
  session: string,
  limit: number,
  signal: AbortSignal,
  report: (delivery: BiliDelivery) => void
) {
  if (!/^BI-MV-[a-f0-9]{64}$/.test(t.id) || !/^\d{1,16}$/.test(session)) return respond(null, 404)
  const now = Date.now()
  for (const [key, value] of sessions) if (value.used < now - 30 * 60 * 1000) sessions.delete(key)
  const makeUrl = (key: string, name: string) =>
    'light://hls/' + t.id + '/' + key + '-' + name + '?session=' + session
  try {
    if (token === 'index.m3u8') {
      const plan = await sourceAdapter('BI')?.dash?.(t, limit, 'play', signal)
      if (!plan) return respond(null, 415)
      const [audio, video] = await Promise.all(
        [plan.audio, plan.video[0]].map((x) => openDash(x, plan.seconds, signal))
      )
      signal.throwIfAborted()
      const key = randomUUID()
      const indexes = new Map([
        ['a', audio],
        ['v' + video.track.qn, video]
      ])
      sessions.set(key, { id: t.id, remote: t.remote?.id, session, plan, indexes, used: Date.now() })
      if (sessions.size > 6) sessions.delete(sessions.keys().next().value!)
      const lines = [
        '#EXTM3U',
        '#EXT-X-VERSION:7',
        '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="AAC",DEFAULT=YES,AUTOSELECT=YES,URI="' +
          makeUrl(key, 'a.m3u8') +
          '"'
      ]
      for (const v of plan.video) {
        lines.push(
          '#EXT-X-STREAM-INF:BANDWIDTH=' +
            (v.bandwidth + plan.audio.bandwidth) +
            ',RESOLUTION=' +
            v.width +
            'x' +
            v.height +
            ',CODECS="' +
            v.codec +
            ',' +
            plan.audio.codec +
            '",AUDIO="audio",NAME="' +
            v.qn +
            '"',
          makeUrl(key, 'v' + v.qn + '.m3u8')
        )
      }
      return respond(lines.join('\n') + '\n')
    }
    const match = /^([0-9a-f-]{36})-(a|v\d{1,3})(?:\.m3u8|-(\d{1,4})\.m4s)$/.exec(token)
    if (!match) return respond(null, 404)
    const [, key, name, part] = match
    const entry = sessions.get(key)
    if (!entry || entry.id !== t.id || entry.session !== session || entry.remote !== t.remote?.id)
      return respond(null, 404)
    entry.used = now
    const { plan, indexes } = entry
    let index = indexes.get(name)
    if (!index && part == null) {
      const variant = plan.video.find((v) => 'v' + v.qn === name)
      if (!variant) return respond(null, 404)
      index = await openDash(variant, plan.seconds, signal)
      indexes.set(name, index)
    }
    if (!index) return respond(null, 404)
    const { track, list } = index
    if (part == null) {
      const url = (n: number) => makeUrl(key, name + '-' + n + '.m4s')
      const lines = [
        '#EXTM3U',
        '#EXT-X-VERSION:7',
        '#EXT-X-TARGETDURATION:' + list.target,
        '#EXT-X-PLAYLIST-TYPE:VOD',
        '#EXT-X-MAP:URI="' + url(0) + '"'
      ]
      for (let n = 1; n < list.parts.length; n++)
        lines.push('#EXTINF:' + list.parts[n].duration + ',', url(n))
      return respond(lines.join('\n') + '\n#EXT-X-ENDLIST\n')
    }
    if (!list.parts[+part]) return respond(null, 404)
    const bytes = await dashPart(index, +part, signal)
    signal.throwIfAborted()
    const target = dashTier(plan.delivery.available, limit) ?? plan.video[0].qn
    if (track.video && +part > 0 && entry.reported !== track.qn && target === track.qn) {
      report({ ...plan.delivery, requested: biliQn(limit), returned: track.qn })
      entry.reported = track.qn
    }
    return respond(bytes, 200, track.video ? 'video/mp4' : 'audio/mp4')
  } catch (e) {
    signal.throwIfAborted()
    return respond(null, e instanceof NotAvailable ? 403 : 502)
  }
}

import { withAccountReads } from '../../integrations/accountReads'
import { setTimeout as delay } from 'node:timers/promises'
import { fmId } from '../../../shared/ximalaya'
import { obj } from '../../media/remote'
import { aacList, aacPart } from './aac'
import { station } from './fm'

async function endpoint(id: string, signal: AbortSignal) {
  const row = await withAccountReads('XM', () => station('fm_' + id, signal))
  const urls = obj(row.playUrl)
  const value = urls.aac64 || urls.aac24
  const u = typeof value === 'string' ? URL.parse(value) : null
  if (
    !u ||
    !/^https?:$/.test(u.protocol) ||
    u.host !== 'live.ximalaya.com' ||
    u.username ||
    u.password ||
    u.hash ||
    !['24', '64'].some((rate) => u.pathname === '/radio-first-page-app/live/' + id + '/' + rate + '.m3u8')
  )
    throw Error('station')
  u.protocol = 'https:'
  return u.href
}

// 独立于播放、增益和数字信号处理。每个完整 ADTS 分段只写一次，记录滑动窗口外丢失的分段。
export async function* capture(key: string, signal: AbortSignal) {
  const id = fmId.exec(key)?.[1]
  if (!id) throw Error('id')
  let stream = '',
    expires = 0,
    next = -1,
    failures = 0,
    last = Date.now()
  while (!signal.aborted) {
    const request = AbortSignal.any([signal, AbortSignal.timeout(14000)])
    let wait = 3000
    try {
      if (!stream || Date.now() > expires) {
        stream = await endpoint(id, request)
        expires = Date.now() + 60000
      }
      const { sequence, parts } = await aacList(stream, id, false, request)
      if (next < 0) next = sequence + parts.length - 1
      for (let i = Math.max(0, next - sequence); i < parts.length; i++) {
        const data = await aacPart(parts[i], request)
        signal.throwIfAborted()
        yield { data, seconds: parts[i].seconds, missed: sequence + i - next }
        next = sequence + i + 1
        failures = 0
        last = Date.now()
      }
    } catch {
      if (signal.aborted) return
      stream = ''
      yield null
      wait = Math.min(8000, 1000 * 2 ** Math.min(3, failures++))
    }
    if (Date.now() - last > 90000) throw Error('stalled')
    await delay(wait, undefined, { signal })
  }
}

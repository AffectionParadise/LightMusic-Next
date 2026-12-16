import { createHash } from 'node:crypto'
import { get } from './catalogue'
// Public catalogue request parameters from QiReqBuilder.
export async function qiDirectory(path: string, params: Record<string, string>, signal: AbortSignal) {
  const args = new URLSearchParams({ ...params, appid: '16073360', timestamp: String(Date.now()) })
  args.sort()
  const raw = Array.from(args, ([k, v]) => k + '=' + v).join('&')
  args.set(
    'sign',
    createHash('md5')
      .update(raw + '0b50b02fd0d73a9c4c8c3a781c30845f')
      .digest('hex')
  )
  const r = await get('https://music.91q.com/v1/' + path + '?' + args, signal)
  if (r.errno && Number(r.errno) !== 22000) throw Error('schema ' + r.errno)
  return r
}

import { createHash } from 'node:crypto'
import { get } from './catalogue'
import { rowsOf } from '../media/remote'

const mirrored = new Set(['search', 'song/info', 'tracklist/info', 'artist/info'])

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
  signal.throwIfAborted()
  const mirror = mirrored.has(path)
  const timeout = mirror ? AbortSignal.timeout(4000) : undefined
  const task = timeout ? AbortSignal.any([signal, timeout]) : signal
  const query = '/v1/' + path + '?' + args
  let r
  try {
    r = await get('https://music.91q.com' + query, task)
  } catch (error) {
    signal.throwIfAborted()
    // Only retry verified public catalogue reads within the caller's deadline.
    if (
      !mirror ||
      !(error instanceof Error) ||
      !(error === timeout?.reason || /^HTTP 5\d\d$/.test(error.message))
    )
      throw error
    r = await get('https://music.taihe.com' + query, AbortSignal.any([signal, AbortSignal.timeout(4000)]))
  }
  signal.throwIfAborted()
  if (Number(r.errno) === 22001) throw Error('restricted')
  if (r.errno && Number(r.errno) !== 22000)
    throw Error(/^\d{1,8}$/.test(String(r.errno)) ? 'schema ' + r.errno : 'schema')
  return r
}

const conversions = {
  song: ['songid', 'tsid', /^T\d{1,24}$/],
  album: ['albumid', 'psid', /^P\d{1,24}$/],
  artist: ['artistid', 'asid', /^A\d{1,24}$/]
} as const

// Playlist and chart IDs are already numeric. Never apply this conversion to them.
export async function qiId(kind: keyof typeof conversions, id: string, signal: AbortSignal) {
  signal.throwIfAborted()
  if (!/^\d+$/.test(id)) return id
  if (!/^[1-9]\d{0,23}$/.test(id)) throw Error('id')
  const [from, to, pattern] = conversions[kind]
  const { data } = await qiDirectory(kind + '/' + from + '2' + to, { [from]: id }, signal)
  const row = rowsOf(data).find((t) => String(t[from]) === id)
  if (!Array.isArray(data) || (!row && data.length)) throw Error('schema id')
  const code = row?.[to]
  if (typeof code !== 'string' || !pattern.test(code)) throw Error('id')
  return code
}

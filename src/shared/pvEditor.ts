export const pvFormats = ['mp4', 'zip', 'json', 'wav', 'lrc'] as const
export type PvFormat = typeof pvFormats[number]
export const pvChunk = 2 * 1024 * 1024
export type PvRequest = { token: string } & (
  | { type: 'audio'; session: number; track: string }
  | { type: 'begin'; format: PvFormat; name: string; quick: boolean }
  | { type: 'write'; offset: number; bytes: Uint8Array }
  | { type: 'reset' | 'finish' | 'cancel' }
)
export type PvResponse =
  | { status: 'ok'; name?: string; pcm?: Uint8Array }
  | { status: 'cancel' | 'error' | 'limit' | 'unavailable' }

export function isPvRequest(data: unknown): data is PvRequest {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false
  const r = data as PvRequest
  if (typeof r.token !== 'string' || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(r.token)) return false
  const count = Object.keys(r).length
  switch (r.type) {
    case 'audio': return count === 4 && Number.isSafeInteger(r.session) &&
      typeof r.track === 'string' && !!r.track && r.track.length <= 256
    case 'begin': return count === 5 && pvFormats.includes(r.format) && typeof r.name === 'string' &&
      r.name.length <= 180 && typeof r.quick === 'boolean' && (!r.quick || r.format === 'mp4')
    case 'write': return count === 4 && Number.isSafeInteger(r.offset) && r.offset >= 0 &&
      r.bytes instanceof Uint8Array && r.bytes.length > 0 && r.bytes.byteLength <= pvChunk
    case 'cancel': case 'reset': case 'finish': return count === 2
    default: return false
  }
}

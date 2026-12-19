import { createHash } from 'node:crypto'
import type { Local } from '../../shared/model'
import type { Mark } from '../../shared/playbackTools'
import { z } from 'zod'

const schema = z.object({
  format: z.literal('LightMusic-Progress-1'),
  records: z
    .array(
      z.object({
        key: z.string().regex(/^[a-f0-9]{64}$/),
        position: z.number().min(0).max(604800).optional(),
        marks: z
          .array(z.object({ time: z.number().min(0).max(604800), label: z.string().max(160) }))
          .max(500)
      })
    )
    .max(20000)
})
function matchingKey(t: Local) {
  const id = t.path ? t.fingerprint?.sample : t.source && t.remote?.id ? String(t.remote.id) : ''
  if (!id) return ''
  return createHash('sha256')
    .update(JSON.stringify([t.source || 'file', id, !!t.video]))
    .digest('hex')
}
export function exportNotes(library: Local[]) {
  const records = library.flatMap((t) => {
    const key = matchingKey(t),
      n = t.playbackNotes
    if (!key || !n || (!n.position && !n.marks?.length)) return []
    return [
      { key, position: n.position, marks: (n.marks || []).map((m) => ({ time: m.time, label: m.label })) }
    ]
  })
  const data = JSON.stringify(schema.parse({ format: 'LightMusic-Progress-1', records }))
  if (Buffer.byteLength(data) > 4194304) throw Error('Too many bookmarks')
  return data
}
export function compareNotes(data: string, library: Local[]) {
  const source = schema.parse(JSON.parse(data))
  const map = new Map<string, Local | null>()
  for (const item of library) {
    const key = matchingKey(item)
    if (key) map.set(key, map.has(key) ? null : item)
  }
  const result = new Map<string, { item: Local; marks: Mark[]; position?: number; before: string }>()
  for (const { key, marks, position } of source.records) {
    const item = map.get(key)
    if (!item || result.has(key)) continue
    const n = item.playbackNotes
    const combined = (n?.marks || []).slice()
    for (const m of marks) {
      if (combined.length >= 500) break
      if (
        (!item.duration || m.time <= item.duration) &&
        !combined.some((x) => Math.abs(x.time - m.time) < 0.05 && x.label === m.label)
      )
        combined.push(m)
    }
    // A seek can quantize the decoded position. Keep the current playhead for sub-ms drift.
    const changed = position != null && (n?.position == null || Math.abs(position - n.position) >= 0.001)
    const next = changed && position && (!item.duration || position < item.duration) ? position : n?.position
    if (next === n?.position && combined.length === (n?.marks?.length || 0)) continue
    result.set(key, {
      item,
      marks: combined.sort((a, b) => a.time - b.time),
      position: next,
      before: JSON.stringify([n?.position, n?.marks])
    })
    if (result.size >= 1000) break
  }
  return result
}

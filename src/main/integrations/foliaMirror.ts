import { z } from 'zod'
import { publicThemeRecord, restorableFingerprint, themeRow, type ThemeRecord } from './foliaArchive'

// Folia v0.8.6 syncMerkle.ts uses UTF-16 code units and unsigned 32-bit
// bucket summaries. These detect changes, not authenticity.
function checksum(value: string) {
  let h = 2166136261
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619)
  return h >>> 0
}
const bucketOf = (row: ThemeRecord) => checksum(row.fingerprint) % 256
export function bucketSummary(rows: ThemeRecord[]) {
  const result = Array.from({ length: 256 }, (_, bucketId) => ({ bucketId, count: 0, hash: '0' }))
  for (const row of rows) {
    const bucket = result[bucketOf(row)]
    bucket.count++
    bucket.hash = String((Number(bucket.hash) ^ checksum(row.fingerprint + '\0' + row.updatedAt)) >>> 0)
  }
  return result
}

const manifest = z.object({
  schemaVersion: z.literal(1), bucketCount: z.literal(256),
  buckets: z.array(z.object({
    bucketId: z.number().int().min(0).max(255),
    count: z.number().int().min(0).max(4000), hash: z.string().regex(/^\d{1,10}$/)
  })).length(256)
})
const page = z.object({ themes: z.array(themeRow).max(4000), cursor: z.string().max(1024).nullish() })
export type ReadThemes = (name: 'themes/manifest' | 'themes/list' | 'themes/bucket', body?: unknown) => Promise<unknown>

export function newestThemes(rows: ThemeRecord[]) {
  const selected = new Map<string, ThemeRecord>()
  for (const row of rows) {
    const previous = selected.get(row.fingerprint)
    if (!previous || Date.parse(row.updatedAt) > Date.parse(previous.updatedAt)) selected.set(row.fingerprint, row)
  }
  return [...selected.values()]
}

export function serverUpdates(input: unknown[], existing: ThemeRecord[]) {
  const current = new Map(existing.map(record => [record.fingerprint, Date.parse(record.updatedAt)]))
  const accepted = input.flatMap(value => {
    const parsed = themeRow.safeParse(value)
    if (!parsed.success || !restorableFingerprint(parsed.data.fingerprint)) return []
    const previous = current.get(parsed.data.fingerprint)
    if (previous !== undefined && previous >= Date.parse(parsed.data.updatedAt)) return []
    return [publicThemeRecord(parsed.data)]
  })
  return newestThemes(accepted)
}

// Cache only for one authenticated connection. Never install a partial
// transfer, or quietly mix two remote revisions on a cancelled download.
export class FoliaMirror {
  private rows: ThemeRecord[] = []
  async refresh(read: ReadThemes) {
    const raw = await read('themes/manifest')
    let next: ThemeRecord[] = []
    if (raw === null) {
      // Earlier servers only implement the cursor-based export.
      const seen = new Set<string>()
      let cursor: string | null = null
      do {
        const data = page.parse(await read('themes/list', { cursor, limit: 256 }))
        next.push(...data.themes)
        cursor = data.cursor || null
        if (next.length > 4000 || seen.size >= 32 || (cursor && seen.has(cursor))) throw Error('badData')
        if (cursor) seen.add(cursor)
      } while (cursor)
    } else {
      const remote = manifest.parse(raw).buckets
      if (new Set(remote.map(b => b.bucketId)).size !== 256 ||
          remote.reduce((n, b) => n + b.count, 0) > 4000) throw Error('badData')
      const differs = (rows: ThemeRecord[]) => {
        const local = bucketSummary(rows)
        return remote.filter(b => b.count !== local[b.bucketId].count || b.hash !== local[b.bucketId].hash)
      }
      const changed = differs(this.rows)
      const stale = new Set(changed.map(b => b.bucketId))
      next = this.rows.filter(row => !stale.has(bucketOf(row)))
      const required = changed.filter(b => b.count > 0).map(b => b.bucketId)
      for (let i = 0; i < required.length; i += 16) {
        const bucketIds = required.slice(i, i + 16)
        const { themes } = page.parse(await read('themes/bucket', { bucketIds }))
        if (themes.some(t => !bucketIds.includes(bucketOf(t))) || next.length + themes.length > 4000)
          throw Error('badData')
        next.push(...themes)
      }
      if (differs(next).length || newestThemes(next).length !== next.length) throw Error('badData')
    }
    if (Buffer.byteLength(JSON.stringify(next)) > 4 * 1024 * 1024) throw Error('badData')
    this.rows = newestThemes(next)
    return this.rows
  }
}

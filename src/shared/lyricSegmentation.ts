export type LyricSegmentSource = 'manual' | 'accepted-ai'

export type LyricSegmentRow = {
  startMs: number
  textDigest: string
  occurrence: number
  voice: 'lead' | 'backing'
  cuts: number[]
  source: LyricSegmentSource
}

export type LyricSegmentStore = Record<string, LyricSegmentRow[]>

const maxTracks = 256
const maxRows = 512
const maxCuts = 2048

export function validLyricSegmentStore(value: unknown): value is LyricSegmentStore {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const entries = Object.entries(value)
  if (entries.length > maxTracks) return false
  return entries.every(([track, rows]) => {
    if (!track || ['__proto__', 'constructor', 'prototype'].includes(track) || track.length > 520 || !rows || !Array.isArray(rows) || rows.length > maxRows) return false
    return rows.every((row) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return false
      const value = row as Record<string, unknown>
      return (
        Number.isSafeInteger(value.startMs) && Number(value.startMs) >= 0 && Number(value.startMs) <= 604800000 &&
        typeof value.textDigest === 'string' && /^[0-9a-f]{8}$/i.test(value.textDigest) &&
        Number.isSafeInteger(value.occurrence) && Number(value.occurrence) >= 0 && Number(value.occurrence) <= 10000 &&
        (value.voice === 'lead' || value.voice === 'backing') &&
        (value.source === 'manual' || value.source === 'accepted-ai') &&
        Array.isArray(value.cuts) && value.cuts.length <= maxCuts &&
        value.cuts.every((cut, i, cuts) => Number.isSafeInteger(cut) && Number(cut) > (i ? cuts[i - 1] : 0) && Number(cut) <= 4096)
      )
    })
  })
}

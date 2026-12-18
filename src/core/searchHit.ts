import type { Local } from '../shared/model'

// Keep provider, release and recording identity separate from display order.
export type Hit = {
  source?: string
  id: string
  kind?: string
  name?: string
  title?: string
  by?: string
  artist?: string
  album?: string
  credits?: { name: string }[]
  duration?: number
  video?: boolean
  lyricHit?: { text: string }
  suggestion?: boolean
  catalogueMatch?: boolean
}
export function hitKey(t: Hit) {
  return JSON.stringify([t.source, t.kind || 'track', t.id])
}

// Ranking and publicInfo both need structured credits and provider flags.
function linkId(value: unknown) {
  if (typeof value !== 'number' && typeof value !== 'string') return
  const id = String(value)
  if (/^[a-zA-Z0-9_][\w-]{0,119}$/.test(id) && id !== '0') return id
}
export function sourceFields(t: Local) {
  return {
    suggestion: !!t.remote?.suggestion,
    catalogueMatch: !!t.remote?.catalogueMatch,
    releaseId: t.album ? linkId(t.remote?.releaseId) : undefined,
    credits: Array.isArray(t.remote?.credits)
      ? t.remote.credits
          .slice(0, 30)
          .flatMap((c) =>
            typeof c?.name === 'string' && c.name ? [{ id: linkId(c.id), name: c.name.slice(0, 512) }] : []
          )
      : undefined
  }
}

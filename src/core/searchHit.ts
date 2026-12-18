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

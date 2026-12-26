import type { FoliaFeatures } from '../core/foliaAnalysis'

let data: FoliaFeatures | undefined
let key = ''
let revision = 0
let hits: ReturnType<typeof drumHits> | null = null
let vocal: ReturnType<typeof vocalEnvelope> | null = null

function drumHits(drums: NonNullable<FoliaFeatures['drums']>) {
  return {
    times: Float64Array.from(drums, d => d.time),
    strengths: Float32Array.from(drums, d => d.strength),
    kinds: Uint8Array.from(drums, d => d.kind === 'kick' ? 0 : d.kind === 'snare' ? 1 : 2)
  }
}
function vocalEnvelope({ levels, start }: NonNullable<FoliaFeatures['vocals']>) {
  const fps = 10
  const from = Math.round(start * fps)
  const db = new Float32Array(from + levels.length).fill(-100)
  levels.forEach((v, i) => { db[from + i] = 20 * Math.log10(Math.max(v, 0.00001)) })
  const top = db.slice(from).sort()[Math.floor(levels.length * 0.97)]
  const onsets = []
  for (let i = from; i < db.length; i++) {
    if (db[i] > Math.max(top - 28, -60) && db[i] - (db[i - 1] ?? -100) >= 6) onsets.push(i)
  }
  return { db, fps, top, from, onsets: Uint32Array.from(onsets) }
}

export function setSnapshot(features?: FoliaFeatures) {
  data = features
  key = 'stage-' + ++revision
  hits = data?.drums?.length ? drumHits(data.drums) : null
  vocal = data?.vocals?.levels.length ? vocalEnvelope(data.vocals) : null
  const strong = data?.downbeats ?? []
  let pos = 0
  const events = (data?.beatTimes ?? []).map(t => {
    while (strong[pos] < t - 0.09) pos++
    return { t, kind: Math.abs(strong[pos] - t) < 0.09 ? 'downbeat' : 'beat' }
  })
  return { key, events }
}
export const getDrumHits = (id: string) => id === key ? hits : null
export const getVocalEnvelope = (id: string) => id === key ? vocal : null

// No access by arbitrary song ID, mutable host data, audio samples, model or storage.
export const stageAnalysis = Object.freeze({
  getBeats: () => data ? structuredClone({ beats: data.beatTimes, downbeats: data.downbeats ?? [], coverage: data.coverage }) : null,
  getDrums: () => data?.drums ? structuredClone(data.drums) : null,
  getVocalEnvelope: () => data?.vocals ? { fps: 10, start: data.vocals.start, levels: [...data.vocals.levels] } : null
})

export type DrumHit = { time: number; kind: 'kick' | 'snare' | 'hat'; strength: number }
export type FoliaFeatures = {
  beatTimes: number[]
  downbeats?: number[]
  provider?: string
  drums?: DrumHit[]
  vocals?: { start: number; levels: number[] }
  coverage?: [number, number][]
}
export type FoliaScan = {
  session: number
  status: 'waiting' | 'checking' | 'uncached' | 'analyzing' | 'ready' | 'missing' | 'unsupported' | 'failed' | 'partial'
  cached?: boolean
  timedOut?: boolean
  data?: FoliaFeatures
  job?: string
  device?: 'webgpu' | 'mnn' | 'fallback'
}
export type StemInput = { weights?: Uint8Array; pcm: Int16Array; samples: number }
export type StemSummary = { drums: DrumHit[]; voice: number[] }

export type MixBlock = { offset: number; channels: Float32Array[][] }

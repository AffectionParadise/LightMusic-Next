export type MixKind = 'gapless' | 'beat' | 'bars' | 'beats' | 'playOut' | 'reverb' | 'crossfade'
export type MixDecision = {
  kind: MixKind
  exit: number
  entry: number
  seconds: number
  rate: number
  glide: boolean
  pivot: number
  gain: number
  recoverDb?: number
  release: number
  score: number
  clash: number
  stems?: [string, string]
  lead?: number
  beat: number
}
export type MixDevice = { id: string; index: number; name: string; mib: number }
export type MixRejection = 'signal' | 'window' | 'silence' | 'grid' | 'protection' | 'voices' | 'collision'
export type MixTrace = {
  tried: number
  rejected: Partial<Record<MixRejection, number>>
  top: Pick<MixDecision, 'kind' | 'score' | 'seconds' | 'clash' | 'exit' | 'entry' | 'rate'>[]
  sync?: 'tempo' | 'deviation' | 'grid'
}
export type NeuralWindow = { pcm: [Int16Array, Int16Array]; weights: Uint8Array }
export type MixView = {
  neural?: boolean
  trace?: MixTrace
  providers?: string[]
  session: number
  key: string
  status: 'analyzing' | 'preloadFailed' | 'unavailable' | 'ready' | 'unsupported' | 'late'
  plan?: MixDecision
  fallbackFade?: { duration: number; offset: number }
  bpm?: number[]
  models?: string[]
  analysis?: import('./foliaAnalysis').FoliaFeatures
}

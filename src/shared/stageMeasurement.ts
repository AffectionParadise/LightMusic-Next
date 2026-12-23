import type { State } from './model'

export function stageModels({ prefs: p, mixFiles }: Pick<State, 'prefs' | 'mixFiles'>) {
  const requested = [p.mixBeatModel, p.mixKeyModel, p.mixVocalModel]
  const models = requested.map((on, i) => !!on && !p.mixSuspend &&
    (mixFiles?.[i] ?? 0) > 0 && (i !== 0 || (mixFiles?.[3] ?? 0) > 0))
  const reason = p.mixSuspend ? 'paused' : !requested.some(Boolean) ? 'off'
    : !models.some(Boolean) ? 'missing' : requested.some((on, i) => on && !models[i]) ? 'partial' : 'ready'
  return { models, reason }
}

export type StageMemory = { total: number; gpu?: number }
type ProcessSample = { type: string; memory?: { workingSetSize?: number } }

// Electron returns per-process working sets in KiB. GPU here means host RAM
// used by the GPU process. It does not report graphics-card memory.
export function stageMemoryPeak(metrics: ProcessSample[], previous?: StageMemory): StageMemory | undefined {
  let total = 0, gpu = 0
  for (const metric of metrics) {
    const size = metric.memory?.workingSetSize
    if (!size || size < 0 || !Number.isFinite(size)) continue
    total += size
    if (metric.type === 'GPU') gpu += size
  }
  if (!total) return previous
  return {
    total: Math.max(total / 1024, previous?.total ?? 0),
    gpu: gpu ? Math.max(gpu / 1024, previous?.gpu ?? 0) : previous?.gpu
  }
}

import { useMemo, useSyncExternalStore } from 'react'
import type { DownloadBatch, Job, State } from '../../../../shared/model'

// A full state replaces all Job objects. Keep transient bytes out of that
// snapshot and out of the playback engine's subscription.
export class ProgressStore {
  private revision = 0
  private sequence = 0
  private active = new Map<string, Job>()
  private pending = new WeakMap<Job, Job>()
  private listeners = new Set<() => void>()
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }
  bind(state: Pick<State, 'jobs' | 'downloadRevision'>) {
    this.revision = state.downloadRevision ?? 0
    this.active.clear()
    this.pending = new WeakMap()
    for (const job of state.jobs)
      if (job.state === '下载中' && job.phase === 'transfer') this.active.set(job.id, job)
  }
  receive = ({ revision, sequence, updates }: DownloadBatch) => {
    if (revision !== this.revision || sequence <= this.sequence) return
    this.sequence = sequence
    let changed = false
    for (const { id, bytes, total, speed } of updates) {
      const job = this.active.get(id)
      if (!job) continue
      this.pending.set(job, { ...job, bytes, total, speed })
      changed = true
    }
    if (changed) for (const fn of this.listeners) fn()
  }
  version = () => this.sequence
  read = (job: Job) => this.pending.get(job) ?? job
}

export const progress = new ProgressStore()

export function useJob<T extends Job | undefined>(job: T): T {
  return useSyncExternalStore(progress.subscribe, () => (job ? progress.read(job) : job) as T)
}
export function useJobs(jobs: Job[], enabled = true) {
  const version = useSyncExternalStore(progress.subscribe, () => enabled ? progress.version() : 0)
  return useMemo(() => enabled && version ? jobs.map(progress.read) : jobs, [jobs, enabled, version])
}

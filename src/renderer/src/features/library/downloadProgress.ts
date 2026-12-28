import { useMemo, useSyncExternalStore } from 'react'
import type { Job } from '../../../../shared/model'
import { progress } from '../../lib/downloadProgress'

export function useJob<T extends Job | undefined>(job: T): T {
  return useSyncExternalStore(progress.subscribe, () => (job ? progress.read(job) : job) as T)
}
export function useJobs(jobs: Job[], enabled = true) {
  const version = useSyncExternalStore(progress.subscribe, () => enabled ? progress.version() : 0)
  return useMemo(() => enabled && version ? jobs.map(progress.read) : jobs, [jobs, enabled, version])
}

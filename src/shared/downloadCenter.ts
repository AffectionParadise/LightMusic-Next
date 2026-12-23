import type { Job } from './model'
import { sourceManifest } from './sources'
import type { AudioLevel } from './quality'

export type DownloadInfo = {
  addedAt?: number
  startedAt?: number
  finishedAt?: number
  elapsed?: number
  attempts?: number
  /** Bytes preserved on the same connection or restored from a verified checkpoint. */
  resumedBytes?: number
  checkpointBytes?: number
  restartReason?:
    'noTag' | 'weakTag' | 'encoded' | 'size' | 'invalid' | 'range' | 'save' | 'segments' | 'alternate'
  requested?: AudioLevel | number
  originalSource?: string
  artist?: string
  album?: string
  phase?: 'resolve' | 'transfer' | 'verify' | 'tags' | 'lyrics' | 'publish'
  startAt?: number
  batchId?: string
  batchName?: string
  subfolder?: string
  priority?: number
  upgradeOf?: string
  previousQuality?: string
  switched?: string[]
  issue?: 'space' | 'permission' | 'network' | 'source' | 'invalid' | 'lyrics'
  integrity?: 'ok' | 'changed' | 'missing' | 'unchecked'
  verifiedAt?: number
  digest?: string
  codec?: string
  sampleRate?: number
  bitDepth?: number
  channels?: number
  duration?: number
  bitrate?: number
  duplicateOf?: string
  lyricWarning?: boolean
  embeddedLyrics?: boolean
  busy?: boolean
  coverFile?: { suffix: string; bytes: number; sha256: string }
}
export const centerOps = [
  'pause',
  'resume',
  'first',
  'up',
  'down',
  'move',
  'schedule',
  'unschedule',
  'verify',
  'duplicates',
  'repairTags',
  'repairCover',
  'saveCover',
  'repairLyrics',
  'upgrade',
  'redownload',
  'offline',
  'append',
  'addTo',
  'import',
  'export',
  'report',
  'undo',
  'details',
  'storage'
] as const
export type CenterOp = (typeof centerOps)[number]
export type CenterRequest = {
  type: 'downloadCenter'
  operation: CenterOp
  jobIds?: string[]
  target?: string
  at?: number
}
export type DirectoryRequest = {
  type: 'downloadDirectory'
  destination: 'root' | 'subfolder'
  key?: string
  ids?: string[]
  name?: string
}
export type QueueRequest = {
  type: 'queueDownloads'
  ids: string[]
  lyrics?: boolean
  name?: string
  at?: number
  preview?: boolean
}
export const inQueue = (j: Job) => ['等待中', '下载中', '已暂停'].includes(j.state)
export const needsFile = (j: Job) =>
  j.state === '已完成' && (!j.fileName || j.integrity === 'missing' || j.integrity === 'changed')
export function jobGroup(j: Job) {
  if (inQueue(j)) return 'active'
  if (needsFile(j) || j.state === '失败' || j.state === '中断') return 'retry'
  return j.state === '已完成' ? 'done' : 'skipped'
}
export function canManage(j: Job, k: CenterOp | 'cancel'): boolean {
  if (j.busy) return false
  const done = jobGroup(j) === 'done',
    music = done && j.kind !== 'video' && j.kind !== 'lyrics'
  switch (k) {
    case 'pause':
      return ['等待中', '下载中'].includes(j.state) && !j.fileName && j.phase !== 'publish'
    case 'cancel':
      return inQueue(j) && !j.fileName && j.phase !== 'publish'
    case 'resume':
      return j.state === '已暂停'
    case 'first':
    case 'up':
    case 'down':
    case 'move':
      return j.state === '等待中' || j.state === '已暂停'
    case 'schedule':
      return canManage(j, 'pause') || j.state === '已暂停'
    case 'unschedule':
      return !!j.startAt && inQueue(j)
    case 'offline':
    case 'append':
    case 'addTo':
      return done && j.kind !== 'lyrics'
    case 'repairTags':
    case 'repairCover':
    case 'saveCover':
    case 'repairLyrics':
      return music && sourceManifest(j.originalSource || j.actualSource)?.lyrics !== false
    case 'upgrade':
      return music
    case 'redownload':
      return j.state === '已完成' || j.state === '已取消' || j.state === '已跳过'
    case 'verify':
    case 'duplicates':
    case 'details':
      return j.state === '已完成' && !!j.fileName
    default:
      return true
  }
}
export function nextJob(jobs: Job[], now = Date.now()) {
  let next: Job | undefined
  for (let i = jobs.length - 1; i >= 0; i--) {
    const j = jobs[i]
    if (j.state !== '等待中' || j.busy || (j.startAt || 0) > now) continue
    if (!next || (j.priority || 0) > (next.priority || 0)) next = j
  }
  return next
}
export function queueOrder(jobs: Job[]) {
  return jobs
    .filter(inQueue)
    .reverse()
    .sort(
      (a, b) =>
        Number(b.state === '下载中') - Number(a.state === '下载中') || (b.priority || 0) - (a.priority || 0)
    )
}
export function moveJobs(
  jobs: Job[],
  picked: Job[],
  op: 'first' | 'move' | 'up' | 'down',
  target?: string
) {
  const queue = queueOrder(jobs).filter((j) => canManage(j, 'move'))
  const selected = new Set(picked)
  const moving = queue.filter((j) => selected.has(j))
  if (!moving.length) return
  const rest = queue.filter((j) => !selected.has(j))
  const first = queue.indexOf(moving[0])
  const at =
    op === 'first'
      ? 0
      : op === 'up'
        ? Math.max(0, first - 1)
        : op === 'down'
          ? first + 1
          : rest.findIndex((j) => j.id === target)
  if (at < 0) return
  // Dropping on the adjacent row must also work in the downward direction.
  const after = op === 'move' && moving.length === 1 && first <= at
  rest.splice(after ? at + 1 : at, 0, ...moving)
  rest.forEach((j, i) => (j.priority = rest.length - i))
}
export function jobProgress(jobs: Job[]) {
  let active = 0,
    paused = 0,
    waiting = 0,
    speed = 0,
    total = 0,
    bytes = 0,
    unknown = false
  for (const j of jobs) {
    if (j.state === '已暂停') paused++
    if (j.state === '等待中') waiting++
    if (j.state !== '下载中') continue
    active++
    speed += j.speed || 0
    if (!j.total) unknown = true
    total += j.total
    bytes += j.bytes
  }
  return {
    active,
    paused,
    waiting,
    speed,
    percent: unknown || !total ? undefined : Math.min(100, Math.floor((bytes * 100) / total))
  }
}

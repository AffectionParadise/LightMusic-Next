import type { State, Track } from '../shared/model'
import { canAttemptPlayback } from '../shared/sources'

export type ImportOutcome =
  | { kind: 'cancelled' | 'empty' | 'failed' | 'listMissing' }
  | { kind: 'imported'; added: number; updated: number; candidateId?: string }

export function candidate(t?: Track) {
  return t && !t.missing && !t.restricted && canAttemptPlayback(t) ? t : undefined
}

export function firstCandidate(tracks: Iterable<Track | undefined>) {
  let video: Track | undefined
  for (const t of tracks) {
    if (!t || !candidate(t)) continue
    if (!t.video) return t
    video ??= t
  }
  return video
}

// 仅从用户主动发起的扫描中确定高亮曲目，扫描期间目录监听器可能另加条目。
export function importOutcome(tracks: Track[], existing: string[]): ImportOutcome {
  if (!tracks.length) return { kind: 'empty' }
  const old = new Set(existing)
  const unique = new Map(tracks.map((t) => [t.id, t]))
  const added: Track[] = [],
    updated: Track[] = []
  for (const t of unique.values()) (old.has(t.id) ? updated : added).push(t)
  const selected = firstCandidate(added) ?? firstCandidate(updated)
  return { kind: 'imported', added: added.length, updated: updated.length, candidateId: selected?.id }
}

export type GuideTask = {
  phase: 'idle' | 'choose' | 'search' | 'migrate' | 'pick' | 'starting' | 'explore' | 'done'
  page: string
  target?: string
  session?: number
  result?: ImportOutcome
  folder?: boolean
  failed?: boolean
  reason?: string
  slow?: boolean
  soundHelp?: boolean
  busy?: boolean
  migration?: number
}

export const idleGuide: GuideTask = { phase: 'idle', page: 'local' }

// 仅明确元数据或纯音乐提示可作纯音乐依据。缺少匹配的伴随文件时仍可能有其他歌词。
export function guideMedia(
  track: Track | undefined,
  state: Pick<State, 'lines' | 'loadingLyrics' | 'lyricGraphic'>
) {
  if (track?.video) return 'video'
  if (state.lyricGraphic) return 'graphic'
  const cue = /^(?:纯音乐(?:，?请欣赏)?|純音樂|instrumental)[。.!！]?$/i
  if (state.lines.length) {
    const only = state.lines.length === 1 ? state.lines[0] : undefined
    return only && (only.kind === 'instrumental' || cue.test(only.text.trim())) ? 'instrumental' : 'lyrics'
  }
  if (state.loadingLyrics) return 'loading'
  return cue.test(track?.genre?.trim() ?? '') ? 'instrumental' : 'missing'
}

export function afterImport(result: ImportOutcome, folder: boolean): GuideTask {
  if (result.kind === 'imported' && result.candidateId)
    return { phase: 'pick', page: 'local', result, target: result.candidateId }
  return { phase: 'choose', page: 'local', folder, result }
}

export type Sample = { session: number; time: number; ticks: number }
// 恢复位置、跳转或时钟停滞均不计作新开始。
export function playbackSample(
  previous: Sample | undefined,
  state: Pick<State, 'session' | 'startedSession' | 'playing' | 'deferred' | 'error'>,
  clock: { session: number; time: number }
): Sample | undefined {
  if (
    !state.playing ||
    state.deferred ||
    state.error ||
    state.session !== state.startedSession ||
    clock.session !== state.session ||
    !Number.isFinite(clock.time)
  )
    return
  const { session, time } = clock
  if (!previous || previous.session !== session) return { session, time, ticks: 0 }
  const delta = time - previous.time
  if (!delta) return previous
  return { session, time, ticks: delta > 0 && delta < 1 ? Math.min(2, previous.ticks + 1) : 0 }
}

export function guidePlayback(
  task: GuideTask,
  id: string | undefined,
  session: number,
  started: boolean,
  failed: boolean
): GuideTask {
  if (!id || (task.phase !== 'starting' && task.phase !== 'explore' && task.phase !== 'done')) return task
  // 命令跨 IPC 传递，重试时上次会话可能仍留有失败状态，仅新失败归本次重试。
  if (task.phase === 'starting' && (task.target !== id || (failed && task.session === session))) return task
  if (failed && id === task.target)
    return { phase: 'pick', page: task.page, target: id, failed: true, session }
  if (started && (task.phase === 'starting' || id !== task.target || task.session !== session))
    return { phase: 'explore', page: task.page, target: id, session }
  return task
}

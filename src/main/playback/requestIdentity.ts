import { active, type Local, type State } from '../../shared/model'

// 解码器接管后，最初标为预备轨的后续范围请求仍属于当前会话。
export function matchesPlaybackRequest(
  s: Pick<State, 'session' | 'transitionFrom'>,
  request?: string | null
) {
  return (
    request == null ||
    request === String(s.session) ||
    (s.transitionFrom != null && request === 'next-' + s.transitionFrom)
  )
}

export type PlaybackIntent = { session: number; stale: () => boolean }

// 会话号只在实际切歌后变化。目录、关联 MV 和本地扫描从开始等待时就应互相取代。
export function createPlaybackIntents(s: Pick<State, 'session'>, isExiting: () => boolean) {
  let revision = 0
  function invalidate() {
    revision++
  }
  function capture(): PlaybackIntent {
    const session = s.session
    const request = revision
    return { session, stale: () => isExiting() || session !== s.session || request !== revision }
  }
  function begin() {
    invalidate()
    return capture()
  }
  return { begin, invalidate, capture }
}

// 队列项和会话未变时，曲库仍可能用同编号的新录音替换原对象。界面轨道只是公开视图。
export function captureRecording(s: State, lookup: (id: string) => Local | undefined) {
  const { session, current } = s
  const id = active(s)?.id
  const original = id && lookup(id)
  if (!original) return
  return () => s.session === session && s.current === current && active(s)?.id === id && lookup(id) === original
}

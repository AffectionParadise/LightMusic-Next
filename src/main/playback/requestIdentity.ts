import type { State } from '../../shared/model'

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

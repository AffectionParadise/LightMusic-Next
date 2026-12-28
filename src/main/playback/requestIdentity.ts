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

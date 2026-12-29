import type { Bridge } from '../../../shared/model'
import { isPlaybackExcerpt } from '../../../shared/access'
import { bufferedAhead } from './seekBuffer'

// 同曲换源先静音追赶时钟，再等主进程确认。取消和关闭只释放当前预热占用的备用台。
export function warmAudio(
  api: Pick<Bridge, 'onWarmAudio' | 'audioWarmed'>,
  session: () => number,
  reserve: () => { original: HTMLVideoElement; next: HTMLVideoElement },
  release: () => void
) {
  let pending: { id: string; token: number; next: HTMLVideoElement; duration: number; ready: boolean } | undefined
  let poll = 0
  function cancel() {
    if (!pending) return
    pending = undefined
    clearInterval(poll)
    release()
  }

  const off = api.onWarmAudio(({ id, session: token, duration = 0, cancel: stop }) => {
    if (stop) {
      if (pending?.id === id && pending.token === token) cancel()
      return
    }
    if (token !== session()) return api.audioWarmed(id, false)
    cancel()
    const { original, next } = reserve()
    const request = { id, token, duration, next, ready: false }
    pending = request
    next.src = 'light://media/' + id
    next.preservesPitch = original.preservesPitch
    next.playbackRate = original.playbackRate
    let positioned = false,
      starting = false
    function reject() {
      if (pending !== request) return
      cancel()
      api.audioWarmed(id, false)
    }
    poll = window.setInterval(() => {
      if (pending !== request) return
      if (token !== session() || original.ended || original.paused || next.error) return reject()
      if (original.seeking || next.seeking || next.readyState < 1 || starting) return
      const now = original.currentTime
      if (!Number.isFinite(next.duration) || next.duration - now < 0.65 || isPlaybackExcerpt(duration, next.duration))
        return reject()
      const speed = original.playbackRate
      if (positioned && next.readyState < 3) return
      if (!positioned || Math.abs(next.currentTime - now) > 0.22) {
        positioned = true
        next.currentTime = now + 0.065 * speed
        return
      }
      if (next.paused) {
        starting = true
        void next.play().then(() => {
          starting = false
        }, reject)
        return
      }
      const drift = next.currentTime - now
      if (Math.abs(drift) > 0.014) {
        const adjusted = speed * Math.max(0.8, Math.min(1.2, 1 - drift * 3))
        if (Math.abs(next.playbackRate - adjusted) > 0.01) next.playbackRate = adjusted
        return
      }
      next.playbackRate = speed
      if (bufferedAhead(next.buffered, next.currentTime) > 0.45 * speed) {
        clearInterval(poll)
        request.ready = true
        api.audioWarmed(id, true)
      }
    }, 24)
  })

  return {
    busy: () => !!pending,
    take(id?: string) {
      // 就绪通知与实际切换之间可能发生取消、解码失败或时长修正。
      if (
        !pending?.ready || pending.id !== id || pending.token !== session() ||
        pending.next.paused || pending.next.error || pending.next.ended ||
        isPlaybackExcerpt(pending.duration, pending.next.duration)
      ) {
        cancel()
        return false
      }
      pending = undefined
      return true
    },
    close() {
      off()
      cancel()
    }
  }
}

import type { Bridge } from '../../shared/model'

// Both decks enter the same effects chain. The spare deck stays silent until
// it has actually decoded, buffered and caught up with the advancing clock.
export function audioHandoff(
  ctx: AudioContext,
  initial: HTMLVideoElement,
  api: Bridge,
  session: () => number
) {
  const output = ctx.createGain()
  function deck(el: HTMLVideoElement, gain: number) {
    const volume = ctx.createGain()
    volume.gain.value = gain
    ctx.createMediaElementSource(el).connect(volume).connect(output)
    return { el, volume }
  }
  const other = document.createElement('video')
  other.crossOrigin = 'anonymous'
  other.playsInline = true
  other.preload = 'auto'
  let live = deck(initial, 1),
    spare = deck(other, 0)
  let pending = '',
    poll = 0,
    retire = 0
  function release() {
    clearTimeout(retire)
    const el = spare.el
    el.pause()
    if (el.hasAttribute('src')) {
      el.removeAttribute('src')
      el.load()
    }
  }
  function cancel() {
    clearInterval(poll)
    if (pending) release()
    pending = ''
  }
  const off = api.onWarmAudio(({ id, session: token, cancel: stop }) => {
    if (stop) {
      if (id === pending) cancel()
      return
    }
    if (token !== session()) return api.audioWarmed(id, false)
    cancel()
    release()
    const original = live.el,
      next = spare.el
    pending = id
    const volume = spare.volume.gain
    volume.cancelScheduledValues(ctx.currentTime)
    volume.setValueAtTime(0, ctx.currentTime)
    next.src = 'light://media/' + id
    next.preservesPitch = original.preservesPitch
    next.playbackRate = original.playbackRate
    let positioned = false,
      starting = false
    function reject() {
      if (pending !== id) return
      cancel()
      api.audioWarmed(id, false)
    }
    poll = window.setInterval(() => {
      if (token !== session() || original.ended || original.paused || next.error) return reject()
      if (original.seeking || next.seeking || next.readyState < 1 || starting) return
      const now = original.currentTime
      if (!Number.isFinite(next.duration) || next.duration - now < 0.65) return reject()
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
      for (let i = 0; i < next.buffered.length; i++) {
        if (
          next.buffered.start(i) <= next.currentTime &&
          next.buffered.end(i) > next.currentTime + 0.45 * speed
        ) {
          clearInterval(poll)
          api.audioWarmed(id, true)
          break
        }
      }
    }, 24)
  })
  function commit(id?: string) {
    if (!pending || pending !== id || spare.el.paused || spare.el.error) {
      cancel()
      return
    }
    pending = ''
    clearInterval(poll)
    const at = ctx.currentTime
    // Short, complementary gain ramps avoid an audible gap or a double attack.
    for (const [gain, start] of [
      [live.volume.gain, 1],
      [spare.volume.gain, 0]
    ] as const) {
      gain.cancelScheduledValues(at)
      gain.setValueAtTime(start, at)
      gain.linearRampToValueAtTime(1 - start, at + 0.085)
    }
    const old = live
    live = spare
    spare = old
    retire = window.setTimeout(release, 125)
    return live.el
  }
  return {
    output,
    commit,
    close() {
      off()
      cancel()
      release()
    }
  }
}

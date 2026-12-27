// The UI only observes the deck clocks already sampled by smartBlend. No
// second timer or media listener may drive playback or infer a transition.
type Frame = {
  serial: number
  session: number
  key: string
  id: string
  progress: number
  incoming: number
}
type Receiver = (sample: Frame | null) => void

export function overlapFeed() {
  const listeners = new Set<Receiver>()
  let latest: Frame | null = null
  let serial = 0
  function emit(sample: Frame | null) {
    latest = sample
    if (!listeners.size) return
    // Keep the observer outside the mixer update. Drop superseded samples,
    // including a start immediately followed by a seek or an abort.
    queueMicrotask(() => {
      if (sample === latest) for (const listen of listeners) listen(sample)
    })
  }
  return {
    observe(listen: Receiver) {
      listeners.add(listen)
      listen(latest)
      return () => { listeners.delete(listen) }
    },
    start(session: number, key: string, id: string, seconds: number, lead = 0) {
      const token = ++serial
      if (latest) emit(null)
      let closed = false
      return {
        sample(t: number, incoming: number) {
          if (closed || token !== serial || !Number.isFinite(t) || !Number.isFinite(incoming) ||
              incoming < 0 || !(seconds > lead && lead >= 0)) return
          const elapsed = t * seconds - lead
          if (!(elapsed > 0)) return
          // Folia handoffProgress.ts uses smoothstep with the text crossover
          // at 0.5. LightMusic requests promotion halfway *after* the pickup.
          const x = Math.min(1, elapsed / (seconds - lead))
          emit({ serial: token, session, key, id, progress: x * x * (3 - 2 * x), incoming })
        },
        end(promoted = false) {
          if (closed || token !== serial) return
          closed = true
          if (!latest) return
          if (promoted) {
            // The new session's config will replace this picture. Clearing
            // first would briefly transition back to the outgoing cover.
            emit({ ...latest, progress: 1 })
            const settled = latest
            queueMicrotask(() => { if (latest === settled) latest = null })
          } else emit(null)
        }
      }
    }
  }
}
export const visualOverlap = overlapFeed()

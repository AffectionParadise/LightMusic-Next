// The frame owns these MotionValues. Only serializable metadata and sampled
// deck clocks cross the message port. No extrapolation is needed during stalls.
type Scalar = { set(value: number): void }
type Packet = {
  serial: number
  session: number
  progress: number
  incoming: number
  song?: { seed: string }
}
type Song<S> = NonNullable<Packet['song']> & {
  progress: S
  currentTime: S
  lines: never[]
  currentLineIndex: number
}
export function songHandoff<S extends Scalar>(
  create: (value: number) => S, show: (value: { session: number; song: Song<S> } | null) => void
) {
  let scope: number | undefined
  let serial = -1
  let current: Song<S> | undefined
  function clear() {
    if (current) show(null)
    current = undefined
  }
  return {
    configure(session?: number) {
      if (session !== scope) {
        scope = session
        serial = -1
        clear()
      }
    },
    receive(packet: Packet | null) {
      if (!packet) return clear()
      const { session, progress, incoming, song } = packet
      if (scope === undefined || scope !== session || !Number.isSafeInteger(packet.serial) || packet.serial < serial ||
          !Number.isFinite(progress) || progress < 0 || progress > 1 || !Number.isFinite(incoming) || incoming < 0) return
      if (serial !== packet.serial || !current) {
        if (!song?.seed) return
        serial = packet.serial
        // The next track's lyric timeline is not available until promotion.
        current = { ...song, progress: create(progress), currentTime: create(incoming), lines: [], currentLineIndex: -1 }
        show({ session, song: current })
        return
      }
      if (song && song.seed !== current.seed) return
      current.currentTime.set(incoming)
      current.progress.set(progress)
      if (song) {
        current = { ...current, ...song }
        show({ session, song: current })
      }
    }
  }
}

import type { Local, State } from '../../shared/model'
import { blockPosition, maxStemDuration, rate, stemEligibility } from '../../core/stemMixer'
import { stemWindow, windowSamples } from '../../core/foliaAnalysis'
import { files, verified } from '../../services/mixCatalog'
import { directStemPcm, type WindowedPcm } from './stemPcm'
import { hasNative } from './foliaNative'
import { openNativeMixer, type NativeMix } from './nativeMixer'
import { decodeChorus } from './chorusAnalysis'

// The main window can only request bounded windows of the current eligible local track.
export class StemSource {
  private run?: { session: number; path: string; dir: string; ctl: AbortController; pcm?: Int16Array | WindowedPcm; mix?: NativeMix }
  constructor(private root: string, private cache: string, private dir: () => string) {}
  stop() {
    this.run?.ctl.abort()
    this.run = undefined
  }
  active(s: State, t?: Local) {
    if (this.run && (this.run.session !== s.session || !s.playing || this.dir() !== this.run.dir ||
        this.run.path !== t?.path || stemEligibility(s, t))) this.stop()
    return !!this.run
  }
  async window(s: State, t: Local | undefined, session: number, index: number, native = false, shift = 0) {
    if (session !== s.session || !Number.isSafeInteger(index) || index < -2 || index >= Math.ceil(maxStemDuration * rate / windowSamples)) return
    if (!Number.isSafeInteger(shift) || shift < 0 || shift >= windowSamples || (shift && (!native || index < 0))) return
    if (index === -2) { this.stop(); return }
    if (!t?.path || !s.playing || stemEligibility(s, t) || s.mixFiles?.[4] !== files[4][1]) return
    let owner: AbortController | undefined
    try {
      if (index === -1) {
        const active = this.active(s, t)
        const reuse = active && native && !this.run?.mix ? this.run?.pcm : undefined
        if ((active && !reuse) || (native && !hasNative())) return
        if (reuse) this.stop()
        const ctl = new AbortController(), dir = this.dir()
        owner = ctl
        this.run = { session, path: t.path, dir, ctl }
        const signal = AbortSignal.any([ctl.signal, AbortSignal.timeout(30000)])
        const path = t.path
        const [pcm, resource] = await Promise.all([
          reuse ?? directStemPcm(path, signal, true).then(raw => raw ?? decodeChorus(this.root, this.cache, { path }, t.duration, signal, 44100, 2)),
          native ? openNativeMixer(dir, ctl.signal) : verified(dir, 4)
        ])
        signal.throwIfAborted()
        if (!pcm?.length || pcm.length > maxStemDuration * rate * 2 || Math.abs(pcm.length / 88200 - t.duration) > 1) throw Error('Incomplete audio')
        if (!this.run || ctl.signal.aborted || !this.active(s, t)) return
        if (!resource) { this.stop(); return }
        this.run.pcm = pcm
        if (typeof resource === 'function') {
          this.run.mix = resource
          return { count: pcm.length / 2 }
        }
        return { weights: new Uint8Array(resource.buffer, resource.byteOffset, resource.length), count: pcm.length / 2 }
      }
      const pcm = this.active(s, t) && this.run?.pcm
      const start = index * windowSamples + shift
      if (!pcm || start >= pcm.length / 2 || native !== !!this.run?.mix) return
      const run = this.run
      if (!run) return
      owner = run.ctl
      const input = pcm instanceof Int16Array ? stemWindow(pcm, start) : await pcm.window(start, owner.signal)
      if (run !== this.run || owner.signal.aborted) return
      if (!run.mix) return input
      // The utility operates on its own zero-based grid. Translate that grid back
      // to the original media clock only after it validates the returned block.
      const block = await run.mix(input, index, pcm.length / 2 - shift)
      if (block && shift) block.offset = blockPosition(index, shift)
      if (owner === this.run?.ctl && !owner.signal.aborted) return block
    } catch {
      if (owner && this.run?.ctl === owner) this.stop()
    }
  }
}

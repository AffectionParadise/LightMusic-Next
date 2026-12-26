import type { Local, State } from '../../shared/model'
import { stemEligibility } from '../../core/stemMixer'
import { stemWindow, windowSamples } from '../../core/foliaAnalysis'
import { files, verified } from '../../services/mixCatalog'
import { directStemPcm } from './stemPcm'
import { decodeChorus } from './chorusAnalysis'

// The main window can only request bounded windows of the current eligible local track.
export class StemSource {
  private run?: { session: number; path: string; dir: string; ctl: AbortController; pcm?: Int16Array }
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
  async window(s: State, t: Local | undefined, session: number, index: number) {
    if (session !== s.session || !Number.isSafeInteger(index) || index < -2 || index > 160) return
    if (index === -2) { this.stop(); return }
    if (!t?.path || !s.playing || stemEligibility(s, t) || s.mixFiles?.[4] !== files[4][1]) return
    let owner: AbortController | undefined
    try {
      if (index === -1) {
        if (this.active(s, t)) return
        const ctl = new AbortController(), dir = this.dir()
        owner = ctl
        this.run = { session, path: t.path, dir, ctl }
        const signal = AbortSignal.any([ctl.signal, AbortSignal.timeout(30000)])
        const path = t.path
        const [pcm, weights] = await Promise.all([
          directStemPcm(path, signal).then(raw => raw ?? decodeChorus(this.root, this.cache, { path }, t.duration, signal, 44100, 2)),
          verified(dir, 4)
        ])
        signal.throwIfAborted()
        if (!pcm?.length || Math.abs(pcm.length / 88200 - t.duration) > 1) throw Error('Incomplete audio')
        if (!this.run || ctl.signal.aborted || !this.active(s, t)) return
        this.run.pcm = pcm
        return { weights: new Uint8Array(weights.buffer, weights.byteOffset, weights.length), count: pcm.length / 2 }
      }
      const pcm = this.active(s, t) && this.run?.pcm
      if (pcm && index * windowSamples < pcm.length / 2) return stemWindow(pcm, index * windowSamples)
    } catch {
      if (owner && this.run?.ctl === owner) this.stop()
    }
  }
}

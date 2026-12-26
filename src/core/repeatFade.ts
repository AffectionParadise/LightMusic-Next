import { isSingleRepeat } from './queue'
import type { State } from '../shared/model'

// Measure only the last 16 s of an already verified stereo decode. A quiet
// recording is not a fade. Require both an absolute floor and a substantial
// drop from this recording, with no later accents in either channel.
export function quietOutro(pcm: Int16Array, rate: number) {
  const block = 2 * Math.round(rate / 10)
  if (block <= 0 || pcm.length < block * 120) return 0
  const powers: number[] = []
  for (let end = pcm.length; end >= block && powers.length < 160; end -= block) {
    let energy = 0
    for (let i = end - block; i < end; i++) energy += pcm[i] * pcm[i]
    powers.push(energy / block)
  }
  const threshold = Math.min(32768 ** 2 * 1e-4, Math.max(...powers) * 0.0025)
  const quiet = powers.findIndex(power => power >= threshold)
  // Ignore codec padding and retain a margin for differing decoder delays.
  return quiet >= 8 ? Math.min(6, (quiet - 2) / 10) : 0
}

// Both the renderer's scheduling clock and the main process's advance guard
// use this offset. Never lengthen the selected gain ramp or skip the intro.
export function repeatFadeOffset(s: Pick<State, 'prefs' | 'current' | 'nextKey' | 'session' | 'duration' | 'repeatFade'>) {
  const fade = s.repeatFade
  if (!fade || fade.session !== s.session || fade.key !== s.current || !isSingleRepeat(s) ||
    s.prefs.transition !== 'crossfade' || s.prefs.speed !== 1 || Math.abs(fade.duration - s.duration) > 1) return 0
  return Math.max(0, Math.min(fade.offset, s.duration / 2 - s.prefs.crossfadeSeconds))
}

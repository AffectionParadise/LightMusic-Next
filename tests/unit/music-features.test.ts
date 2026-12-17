import { it, expect } from 'vitest'
import { estimateMusic } from '../../src/core/musicFeatures'
import { integratedLoudness, measureAudio } from '../../src/core/loudness'
import { albumMembers } from '../../src/shared/albumAnalysis'
import type { Track } from '../../src/shared/model'

it('extracts tempo and a dominant triad without inventing tags for silence', () => {
  const audio = new Float32Array(48000 * 8)
  expect(estimateMusic(audio)).toEqual({})
  for (let i = 0; i < audio.length; i++) {
    for (const f of [261.625565, 329.62756, 391.9954]) audio[i] += Math.sin((i * f * Math.PI) / 24000) * 0.2
    audio[i] *= 0.2 + 0.8 * Math.exp(-(i % 24000) / 4200)
  }
  expect(estimateMusic(audio)).toEqual({ bpm: 120, musicalKey: 'C' })
})
it('uses one relative gate for the album and preserves within-album dynamics', () => {
  const blocks: number[] = []
  const tone = (amp: number) =>
    Float32Array.from({ length: 48000 }, (_, i) => amp * Math.sin((i * Math.PI) / 24))
  const first = measureAudio([tone(0.22)], blocks)
  const second = measureAudio([tone(0.002)], blocks)
  expect(first.lufs - second.lufs).toBeGreaterThan(39)
  expect(integratedLoudness(blocks)).toBeCloseTo(first.lufs, 1)
})
it('excludes remote, video, unrelated artists and incomplete album groups', () => {
  const a = { id: '1', album: 'A', artist: 'B' } as Track
  const b = { ...a, id: '2' }
  expect(
    albumMembers(a, {
      a,
      b,
      c: { ...a, id: '3', artist: 'C' },
      d: { ...b, id: '4', source: 'QQ' },
      e: { ...a, id: '5', video: true }
    })
  ).toEqual(['1', '2'])
  expect(albumMembers(a, { a, b: { ...b, missing: true } })).toEqual([])
})

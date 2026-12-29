import { expect, it } from 'vitest'
import type { Track } from '../../src/shared/model'
import { energyProfile, findAlignment, referenceTrack } from '../../src/renderer/src/features/lyrics/slowAlignment'

function localTrack(patch: Partial<Track> = {}): Track {
  return {
    id: 'a'.repeat(64), title: '本地', artist: '测试', album: '测试', duration: 188,
    format: 'mp3', filename: '本地.mp3', bytes: 1024 * 1024, path: 'C:/music/local.mp3', ...patch
  } as Track & { path: string }
}

it('accepts only a small local MP3 as an alignment reference', () => {
  expect(referenceTrack(localTrack())).toBe('a'.repeat(64))
  for (const patch of [
    { id: 'remote-song' }, { path: undefined }, { source: 'QQ' }, { video: true },
    { missing: true }, { unavailable: 'denied' as const }, { filename: '本地.flac' },
    { duration: 361 }, { bytes: 20 * 1024 * 1024 + 1 }, { channels: 6 }
  ]) expect(referenceTrack(localTrack(patch))).toBeUndefined()
})

it('builds a cancellable low-resolution mono energy profile', async () => {
  const left = new Float32Array(44100).fill(0.25)
  const controller = new AbortController()
  const levels = await energyProfile(left, left, 44100, controller.signal)
  expect(levels).toHaveLength(250)
  expect(levels[224]).toBeCloseTo(Math.log(0.2501))
  controller.abort()
  await expect(energyProfile(left, left, 44100, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
})

it('finds a stable four-millisecond shift and rejects a repeating peak', () => {
  const profile = Float32Array.from({ length: 3000 }, (_, i) => -2 + ((i * 7919) % 1000) / 1000)
  const at = Int32Array.from({ length: 800 }, (_, i) => i + 100)
  const energy = Float32Array.from(at, index => profile[index + 4])
  expect(findAlignment(profile, at, energy, at.length)).toBeCloseTo(0.016)
  const repeated = Float32Array.from({ length: 800 }, (_, i) => profile[(i % 7) + 100])
  expect(findAlignment(profile, at, repeated, repeated.length)).toBeUndefined()
})

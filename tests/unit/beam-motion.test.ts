import { expect, it } from 'vitest'
import { beamMotion } from '../../src/renderer/src/audio/beamMotion'

it('builds and releases with overlap, including silent and unanalysed tracks', () => {
  const bins = new Uint8Array(1024)
  const step = beamMotion(48000 / 2048)
  const start = step(bins, 0.02, 0)
  const peak = step(bins, 0.02, 0.5)
  const end = step(bins, 0.02, 1)
  expect(peak.travel - start.travel).toBeGreaterThan(end.travel - peak.travel)
  expect(peak.length).toBeGreaterThan(start.length)
  expect(peak.brightness).toBeGreaterThan(end.brightness)
  expect(end.length).toBeCloseTo(start.length)
  expect(step(bins, 0, 1).travel).toBe(end.travel)
  expect(step(bins, 4, 1).travel - end.travel).toBeLessThan(0.1)
})

it.each([44100, 48000, 96000, 192000])('responds to attacks without locking onto a sustained note at %i Hz', (rate) => {
  const bins = new Uint8Array(rate > 96000 ? 4096 : rate > 48000 ? 2048 : 1024)
  const bin = rate / (2 * bins.length)
  for (const hz of [80, 1000]) {
    const step = beamMotion(bin)
    bins.fill(0)
    let before = step(bins, 1 / 60, 0.5)
    const quiet = before
    bins.fill(240, Math.round(hz / bin), Math.round(hz / bin) + 3)
    const frames = Array.from({ length: 120 }, () => {
      const frame = step(bins, 1 / 60, 0.5)
      const distance = frame.travel - before.travel
      before = frame
      return { ...frame, distance }
    })
    expect(frames.every((f) => f.distance > 0 && f.brightness <= 1 && f.length <= 396)).toBe(true)
    expect(frames[5].length).toBeGreaterThan(quiet.length + 12)
    expect(frames[5].brightness).toBeGreaterThan(quiet.brightness)
    expect(frames[5].distance).toBeGreaterThan(frames[119].distance)
    expect(frames[119].brightness).toBeCloseTo(quiet.brightness, 3)
  }
})

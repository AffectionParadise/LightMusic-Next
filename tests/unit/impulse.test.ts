import { expect, it } from 'vitest'
import { inspectImpulse, normalizeImpulse } from '../../src/renderer/src/audio/impulseLibrary'

function wave(frames = 48, channels = 1, bits = 16, type = 1) {
  const stride = (channels * bits) / 8
  const bytes = new ArrayBuffer(44 + frames * stride)
  const data = new DataView(bytes)
  const u32 = (pos: number, value: number) => data.setUint32(pos, value, true)
  const u16 = (pos: number, value: number) => data.setUint16(pos, value, true)
  u32(0, 0x46464952)
  u32(4, bytes.byteLength - 8)
  u32(8, 0x45564157)
  u32(12, 0x20746d66)
  u32(16, 16)
  u16(20, type)
  u16(22, channels)
  u32(24, 48000)
  u32(28, 48000 * stride)
  u16(32, stride)
  u16(34, bits)
  u32(36, 0x61746164)
  u32(40, frames * stride)
  return bytes
}

it('bounds RIFF impulses by format, duration and channel layout before decoding', () => {
  for (const bits of [8, 16, 24, 32])
    expect(inspectImpulse(wave(96, 1, bits))).toEqual({ rate: 48000, frames: 96, channels: 1 })
  expect(inspectImpulse(wave(192000, 2, 32, 3)).channels).toBe(2)
  const oversized = wave()
  new DataView(oversized).setUint32(40, 0xffffffff, true)
  for (const bytes of [
    wave(0),
    wave(12, 4),
    wave(192001),
    wave(40, 1, 16, 3),
    wave(24, 1, 16, 17),
    wave().slice(0, -1),
    oversized
  ]) {
    expect(() => inspectImpulse(bytes)).toThrow()
  }
})

it('uses one energy normalization across ears and rejects an empty or corrupt kernel', () => {
  const planes = [Float32Array.of(3, 4), Float32Array.of(2.5, 0)]
  const buffer = {
    numberOfChannels: 2,
    duration: 0.001,
    getChannelData: (ch: number) => planes[ch]
  } as AudioBuffer
  normalizeImpulse(buffer, 2)
  expect(planes[0][1]).toBeCloseTo(0.8)
  expect(planes[1][0]).toBeCloseTo(0.5)
  expect(() => normalizeImpulse(buffer, 1)).toThrow()
  for (const x of [NaN, Infinity, 0]) {
    planes.forEach((p) => p.fill(x))
    expect(() => normalizeImpulse(buffer, 2)).toThrow()
  }
})

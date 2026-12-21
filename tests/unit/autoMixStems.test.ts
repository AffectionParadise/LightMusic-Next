import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { it, expect } from 'vitest'

type Mixer = {
  port: { onmessage: () => void }
  process(input: Float32Array[][], output: Float32Array[][], params: { progress: number[] }): boolean
}
function create(side: number, mask: string, rate: number, neural?: Float32Array) {
  let make: () => Mixer
  const stems = Array(2).fill(mask.repeat(81))
  runInNewContext(readFileSync('src/renderer/src/audio/stemProcessor.js', 'utf8'), {
    sampleRate: rate,
    AudioWorkletProcessor: class {
      port = {}
    },
    registerProcessor(name: string, ctor: new (settings: object) => Mixer) {
      expect(name).toBe('light-stems')
      make = () =>
        new ctor({ processorOptions: { side, stems, neural, seconds: 8, lead: 0, pivot: 0.5, bass: true } })
    }
  })
  return make!()
}

it('interpolates neural gains across worklet blocks and keeps stereo channels independent', () => {
  const bank = new Float32Array(401 * 128)
  for (let i = 0; i <= 400; i++) bank[i * 128] = i === 1 ? 0.25 : 1
  const mixer = create(1, 'f--------', 48000, bank)
  const left = new Float32Array(128).fill(1)
  const right = new Float32Array(128).fill(-0.5)
  const buffers = [new Float32Array(128), new Float32Array(128)]
  const run = (t: number) => mixer.process([[left, right]], [buffers], { progress: [t] })
  let last = 1
  for (const t of [0, 1 / 400, 2 / 400, 1]) {
    expect(run(t)).toBe(true)
    for (let i = 0; i < 128; i++) {
      expect(Math.abs(buffers[0][i] - last)).toBeLessThan(0.006)
      expect(buffers[1][i]).toBe(-0.5 * buffers[0][i])
      last = buffers[0][i]
    }
    expect(last).toBe(t === 1 / 400 ? 0.25 : 1)
  }
  mixer.port.onmessage()
  expect(run(1)).toBe(false)
})

function energy(side: number, mask: string, progress: number, rate: number, stereo = false) {
  const mixer = create(side, mask, rate)
  let power = 0
  const x = new Float32Array(128),
    y = new Float32Array(128)
  const output = [new Float32Array(128), new Float32Array(128)]
  for (let frame = 0; frame < 240; frame++) {
    for (let j = 0; j < 128; j++) {
      x[j] = Math.sin((2 * Math.PI * 920 * (frame * 128 + j)) / rate) * 0.5
      y[j] = -x[j]
    }
    expect(mixer.process([stereo ? [x, y] : [x]], [output], { progress: [progress] })).toBe(true)
    if (progress === 0 || progress === 1) expect(output[0]).toEqual(x)
    if (frame >= 180) for (const s of output[0]) power += s * s
  }
  mixer.port.onmessage()
  expect(mixer.process([[]], [output], { progress: [1] })).toBe(false)
  return power
}

it('keeps dry endpoints, switches the ducked voice and preserves side content without a model', () => {
  const full = 'fffffffff'
  expect(energy(0, full, 0, 44100)).toBeGreaterThan(0)
  expect(energy(1, full, 1, 48000)).toBeGreaterThan(0)
  const untouched = energy(0, full, 0.3, 48000)
  expect(energy(1, full, 0.7, 48000)).toBeCloseTo(untouched, 5)
  expect(energy(0, full, 0.7, 48000)).toBeLessThan(untouched * 0.06)
  expect(energy(1, full, 0.3, 48000)).toBeLessThan(untouched * 0.06)
  expect(energy(1, 'f--------', 0.3, 44100, true)).toBeCloseTo(energy(1, '0--------', 0.3, 44100, true), 4)
})

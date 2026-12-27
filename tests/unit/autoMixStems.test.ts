import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { it, expect } from 'vitest'
import { empty } from '../../src/shared/model'
import { update } from '../../src/main/preferences/preferences'

type Mixer = {
  port: { onmessage: () => void }
  process(input: Float32Array[][], output: Float32Array[][], params: { progress: number[] }): boolean
}
function create(side: number, mask: string, rate: number, neural?: Float32Array, roll = 0, beat = 0.5, pivot = 0.5) {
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
        new ctor({ processorOptions: { side, stems, neural, seconds: 8, lead: 0, pivot, beat, roll, bass: true } })
    }
  })
  return make!()
}

it('keeps old profiles dry, bounds the roll setting and restores zero', () => {
  const prefs = empty().prefs
  expect(prefs.mixRoll).toBe(0)
  update(prefs, { mixRoll: 75 })
  for (const mixRoll of [NaN, 0.25, '100', null, -1, 101]) {
    update(prefs, { mixRoll })
    expect(prefs.mixRoll).toBe(75)
  }
  update(prefs, { mixRoll: 0 })
  expect(prefs.mixRoll).toBe(0)
})

it('leaves the incoming deck and short or unmetered overlaps untouched', () => {
  for (const [side, beat, pivot] of [[1,0.5,0.5],[0,0,0.5],[0,0.5,0.05],[0,Infinity,0.5]]) {
    const mixer = create(side, '0--------', 48000, undefined, 100, beat, pivot)
    expect(mixer).not.toHaveProperty('roll')
  }
})

it('retires captured attacks on seek, starvation and stop for both stem paths', () => {
  for (const neural of [undefined, new Float32Array(128).fill(0.001)]) {
    for (const interrupt of ['seek','starve','stop']) {
      const mixer = create(0,'0--------',48000,neural,100)
      const dst = [new Float32Array(128),new Float32Array(128)]
      const input = new Float32Array(128)
      input[10] = 0.8
      mixer.process([[input]], [dst], {progress:[0]})
      expect(mixer).toHaveProperty('roll.done', false)
      if (interrupt === 'stop') mixer.port.onmessage()
      else mixer.process(interrupt === 'seek' ? [[input]] : [[]], [dst], {progress:[0.32]})
      if (interrupt === 'seek') expect(mixer).toHaveProperty('roll.done', true)
      else expect(mixer).not.toHaveProperty('roll.previous')
    }
  }
})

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

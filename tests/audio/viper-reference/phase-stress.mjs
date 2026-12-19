// Stress the same processor used in playback, without claiming that Node
// timings predict browser scheduling or the sound card's actual latency.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { compileFunction } from 'node:vm'
import { viperDefaults } from '../../../src/shared/viper.ts'
import { measurePeaks } from './true-peak.mjs'

registerHooks({
  resolve(specifier, ctx, next) {
    if (specifier === '../../../shared/viper')
      return { url: new URL('../../../src/shared/viper.ts', import.meta.url).href, shortCircuit: true }
    return next(specifier, ctx)
  }
})
const { viperPlan } = await import('../../../src/renderer/src/audio/viper.ts')
const create = compileFunction(
  readFileSync(new URL('../../../src/renderer/src/audio/signal.js', import.meta.url), 'utf8'),
  ['sampleRate', 'AudioWorkletProcessor', 'registerProcessor']
)
function fixture(rate) {
  const length = Math.ceil((1.5 * rate) / 128) * 128
  let seed = 7348
  const sign = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) < 2147483648 ? -1 : 1)
  return [0, 1].map((ch) =>
    Float32Array.from({ length }, (_, i) => {
      const t = i / rate
      // Full scale pairs straddling quantum boundaries, a chirp passing
      // through Fs/4, opposite polarity treble and binary broadband noise.
      if (t < 0.25) return (i & 127) === 127 || (i & 127) === 0 ? (ch ? -0.7 : 1) : 0
      if (t < 0.75) return 0.95 * Math.sin(2 * Math.PI * i * (0.19 + 0.14 * (t - 0.25)) + 0.8 * ch)
      if (t < 1) return (ch ? -1 : 1) * (i % 4 < 2 ? 0.88 : -0.88)
      return t < 1.25 ? 0.97 * sign() : 0
    })
  )
}

export function measureStress() {
  const measurements = []
  for (const hz of [44100, 48000, 96000, 192000]) {
    let Signal
    create(
      hz,
      class {
        port = {}
      },
      (name, processor) => {
        if (name === 'light-signal') Signal = processor
      }
    )
    const input = fixture(hz)
    for (const room of ['near', 'studio', 'stage', 'hall', 'cinema']) {
      const processor = new Signal({ processorOptions: { lookahead: true } })
      const plan = viperPlan(
        {
          ...viperDefaults,
          mono: false,
          viperEnabled: true,
          viperReference: true,
          viperRoom: room,
          viperLatency: true,
          viperTrim: 6,
          viperTube: 50,
          viperVerb: true,
          viperDry: 75,
          viperArea: 10,
          viperRoomWidth: 10,
          viperReverbWet: 40,
          viperClarity: 0,
          viperBass: 0,
          viperDamping: 30
        },
        hz
      )
      assert.ok(plan.phones)
      const output = input.map((x) => new Float32Array(x.length))
      const blocks = Array.from({ length: input[0].length / 128 }, (_, b) =>
        [input, output].map((pair) => [pair.map((x) => x.subarray(b * 128, (b + 1) * 128))])
      )
      const play = () => {
        processor.port.onmessage({ data: { viper: plan, reset: true } })
        const t = performance.now()
        for (const [src, dst] of blocks) processor.process(src, dst)
        return performance.now() - t
      }
      play()
      const ms = play()
      const peaks = measurePeaks(output)
      console.log(hz, room, ...Object.values(peaks).map((v) => v.toFixed(6)), Math.round(ms) + ' ms')
      assert.ok(
        Object.values(peaks).every((v) => v > 0.1 && v < 1),
        hz + '/' + room
      )
      measurements.push({ rate: hz, room, ...peaks })
    }
  }
  return measurements
}

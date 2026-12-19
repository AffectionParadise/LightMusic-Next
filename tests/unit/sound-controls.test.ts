import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { it, expect } from 'vitest'
import { eqPresets, graphicPreset } from '../../src/shared/eqPresets'

it('identifies the 23 Java graphic curves and the ballad curve by gain, without storing a stale preset selection', () => {
  expect(eqPresets).toHaveLength(24)
  expect(eqPresets.at(-1)?.id).toBe('ballad')
  expect(new Set(eqPresets.map((p) => p.id)).size).toBe(24)
  for (const [i, p] of eqPresets.entries()) {
    expect(p.gains).toHaveLength(10)
    expect(p.gains.every((g) => Math.abs(g) <= 12)).toBe(true)
    expect(graphicPreset([...p.gains])).toBe(i)
  }
  expect(graphicPreset(Array(10).fill(3))).toBe(-1)
})

type Shift = {
  port: { onmessage: (e: { data: { pitch: number; reset?: boolean } }) => void }
  process: (input: Float32Array[][], output: Float32Array[][]) => boolean
}
const code = readFileSync('src/renderer/src/audio/signal.js', 'utf8')
function newShift(sampleRate: number) {
  let Signal!: new () => Shift
  runInNewContext(code, {
    AudioWorkletProcessor: class {
      port = {}
    },
    sampleRate,
    registerProcessor: (name: string, processor: typeof Signal) => {
      if (name === 'light-signal') Signal = processor
    }
  })
  return new Signal()
}
for (const sampleRate of [44100, 48000])
  it(
    'transposes a stereo test tone in semitones at ' +
      sampleRate +
      ' Hz and keeps the original sample count',
    () => {
      const fx = newShift(sampleRate)
      const input = [new Float32Array(128), new Float32Array(128)]
      const out = input.map((a) => new Float32Array(a.length))
      for (const pitch of [-12, -7, -1, 1, 7, 12, 0]) {
        fx.port.onmessage({ data: { pitch } })
        let crossings = 0,
          prev = 0,
          error = 0
        const start = Math.round(0.16 * sampleRate)
        for (let i = 0; i < start + sampleRate; i += 128) {
          for (let j = 0; j < 128; j++) {
            input[0][j] = Math.sin((440 * 2 * Math.PI * (i + j)) / sampleRate)
            input[1][j] = -input[0][j]
          }
          fx.process([input], [out])
          for (let j = 0; j < 128; j++) {
            const v = out[0][j]
            if (i + j >= start && i + j < start + sampleRate) {
              if (prev < 0 && v >= 0) crossings++
              error = Math.max(error, Math.abs(v + out[1][j]), pitch === 0 ? Math.abs(v - input[0][j]) : 0)
            }
            prev = v
          }
        }
        expect(error).toBe(0)
        expect(
          Math.abs(crossings - 440 * 2 ** (pitch / 12)),
          'semitones ' + pitch + ': ' + crossings + ' Hz'
        ).toBeLessThan(3)
      }
      fx.port.onmessage({ data: { pitch: 12, reset: true } })
      input.forEach((a) => a.fill(0))
      fx.process([input], [out])
      expect(out.every((a) => a.every((v) => v === 0))).toBe(true)
    }
  )

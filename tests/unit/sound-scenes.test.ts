import { compileWorklet } from '../helpers/audio-worklet'
import { expect, it } from 'vitest'
import { sound, resetTrackEffects } from '../../src/shared/effects'
import { defaults } from '../../src/shared/model'
import {
  acousticDefaults,
  devices,
  featured,
  listeningSettings,
  seatResponse,
  scenes,
  sceneFor,
  type ListeningPrefs
} from '../../src/shared/listening'
import { update } from '../../src/main/preferences/preferences'
import { presetSettings, studioSettings } from '../../src/renderer/src/features/effects/presetSettings'

type Stage = {
  port: {
    onmessage: (e: { data: { settings: ReturnType<typeof listeningSettings>; reset: boolean } }) => void
  }
  process: (ins: Float32Array[][], outs: Float32Array[][]) => boolean
}
const loadWorklet = await compileWorklet('sceneProcessor')
function stage(sampleRate = 48000) {
  let Node!: new () => Stage
  loadWorklet(sampleRate, (name: string, cl: typeof Node) => {
    expect(name).toBe('listening-stage')
    Node = cl
  })
  const fx = new Node()
  let n = 0
  function set(p: Partial<ListeningPrefs>, reset = false) {
    fx.port.onmessage({
      data: { settings: listeningSettings({ ...sound, ...acousticDefaults, ...p }), reset }
    })
  }
  function render(freq = 440, level = 0.15, blocks = 52, stereo = false) {
    const a = new Float32Array(128),
      b = new Float32Array(128)
    const left = new Float32Array(128),
      right = new Float32Array(128)
    let l = 0,
      r = 0,
      diff = 0,
      peak = 0,
      error = 0
    for (let block = 0; block < blocks; block++) {
      for (let i = 0; i < a.length; i++, n++) {
        a[i] = level * Math.sin((2 * Math.PI * n * freq) / sampleRate)
        b[i] = stereo ? level * Math.sin((2 * Math.PI * n * freq * 1.3) / sampleRate) : a[i]
      }
      // 与 Web Audio 一致，先清空返回缓冲，再与立体声直达通路求和。
      left.fill(0)
      right.fill(0)
      fx.process([[a, b]], [[left, right]])
      if (block < blocks / 2) continue
      for (let i = 0; i < a.length; i++) {
        left[i] += a[i]
        right[i] += b[i]
        l += left[i] ** 2
        r += right[i] ** 2
        peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]))
        error += Math.abs(left[i] - a[i]) + Math.abs(right[i] - b[i])
        diff += Math.abs(left[i] - right[i])
      }
    }
    return { l, r, diff, peak, error }
  }
  return { set, render, fx }
}
it('bypasses seating for old full presets and leaves it unchanged for EQ-only presets', () => {
  const values = structuredClone(sound)
  Reflect.deleteProperty(values, 'seatPosition')
  Reflect.deleteProperty(values, 'seatMode')
  expect(presetSettings({ name: 'Legacy', values })).toMatchObject({ seatMode: 'off', seatPosition: 7 })
  expect(presetSettings({ name: 'Legacy', values, eqOnly: true })).not.toHaveProperty('seatMode')
})
it('keeps sampling, playback fades and unrelated preferences outside effect presets', () => {
  const p = { ...structuredClone(defaults), autoRate: false, rate: 48000, fade: 700, mute: false }
  const values = { ...structuredClone(sound), pitch: 4, mute: true }
  const patch = presetSettings({ name: 'Studio', values })
  update(p, patch)
  expect(p).toMatchObject({ pitch: 4, autoRate: false, rate: 48000, fade: 700, mute: false })
  update(p, studioSettings(sound))
  expect(p).toMatchObject({ pitch: 0, autoRate: false, rate: 48000, fade: 700, mute: false })
  expect(values).toMatchObject({ autoRate: true, rate: 44100, fade: 0, mute: true })
})
it('keeps old profiles dry, rejects invalid seats and mirrors the path correction', () => {
  const p = structuredClone(defaults)
  for (const seatPosition of [null, -1, 2.5, 15, Infinity, '8']) {
    update(p, { seatMode: 'unknown', seatPosition })
    expect([p.seatMode, p.seatPosition]).toEqual(['off', 7])
  }
  update(p, { seatMode: 'headphones', seatPosition: 0 })
  expect(listeningSettings(p)?.seat?.rightDelay).toBeGreaterThan(0)
  expect(listeningSettings({ ...p, mono: true })).toBeNull()
  const left = seatResponse('speakers', 0)!
  const right = seatResponse('speakers', 4)!
  expect(left.leftDelay).toBeGreaterThan(0)
  expect(left.leftDelay).toBeCloseTo(right.rightDelay, 9)
  expect(left.leftGain).toBeLessThan(left.rightGain)
  expect(left.leftGain).toBeCloseTo(right.rightGain, 9)
})
it.each([44100, 48000, 96000])('renders off-centre seating at %i Hz and returns to dry after rapid moves', rate => {
  const { set, render } = stage(rate)
  set({ seatMode: 'headphones', seatPosition: 0 })
  const near = render(300, 0.2, 40)
  expect(near.l).toBeGreaterThan(near.r)
  set({ seatMode: 'speakers', seatPosition: 4 })
  set({ seatMode: 'headphones', seatPosition: 13 })
  set({ seatMode: 'speakers', seatPosition: 0 })
  expect(render(440, 1, 45, true).peak).toBeLessThanOrEqual(0.981)
  const compensated = render(300, 0.2, 40)
  expect(compensated.l).toBeLessThan(compensated.r)
  set({ seatMode: 'off' })
  render(400, 0.3, 24)
  expect(render(400, 0.3, 10).error).toBe(0)
})
it('validates identifiers and both ears, and keeps acoustic tuning when changing tracks', () => {
  const p = structuredClone(defaults)
  expect(listeningSettings(p)).toBeNull()
  update(p, {
    soundScene: 'nonexistent',
    deviceVoice: 42,
    earCurve: [1],
    subBass: -1,
    punch: 101,
    fidelity: Infinity,
    surround: NaN
  })
  expect(listeningSettings(p)).toBeNull()
  for (const invalid of [4.1, -4.1, NaN, '0', null]) {
    update(p, { earCurve: Array(12).fill(invalid) })
    expect(p.earCurve).toEqual(acousticDefaults.earCurve)
  }
  const earCurve = Array(12).fill(2)
  update(p, { ...sceneFor('club').patch, earEnabled: true, earCurve, deviceVoice: 'open' })
  expect(p.subBass).toBe(80)
  resetTrackEffects(p)
  expect(p).toMatchObject({
    soundScene: 'off',
    subBass: 0,
    earCurve,
    earEnabled: true,
    deviceVoice: 'open'
  })
  expect(listeningSettings({ ...p, effectsOn: false })).toBeNull()
})
it('has a neutral bypass and unique presets', () => {
  expect(new Set(scenes.map((s) => s.id)).size).toBe(19)
  expect(featured).toHaveLength(10)
  expect(sceneFor('invalid').id).toBe('off')
  expect(stage().render(800, 0.99, 16, true).error).toBe(0)
})
it.each(scenes.slice(1))('processes $id and returns to exact stereo passthrough', ({ patch }) => {
  const node = stage()
  node.set(patch)
  const audio = node.render(146, 0.3, 52, true)
  expect(audio.error).toBeGreaterThan(1)
  expect(audio.peak).toBeLessThanOrEqual(0.981)
  node.set({ ...patch, effectsOn: false })
  expect(node.render(410, 0.9, 32, true).error).toBe(0)
})
it('keeps stereo continuous when several scene changes arrive during one reflection fade', () => {
  const { set, fx } = stage()
  const last = [0, 0]
  let step = 0, frame = 0
  for (let block = 0; block < 90; block++) {
    set(scenes[block % scenes.length].patch)
    if (block % 5 === 3) continue // 下一个音频块之前收到两条设置消息。
    const input = [0, 1].map((ch) =>
      Float32Array.from({ length: 128 }, (_, i) =>
        0.13 * Math.sin((2 * Math.PI * (frame + i) * 90) / 48000 + ch * 1.23)
      )
    )
    const output = [new Float32Array(128), new Float32Array(128)]
    fx.process([input], [output])
    frame += 128
    for (let ch = 0; ch < 2; ch++) {
      for (let i = 0; i < 128; i++) {
        const value = input[ch][i] + output[ch][i]
        if (block || i) step = Math.max(step, Math.abs(value - last[ch]))
        last[ch] = value
      }
    }
  }
  expect(step).toBeLessThan(0.022)
})

it.each(devices.slice(1))('applies device voice $id to both channels', ({ id }) => {
  const node = stage()
  node.set({ deviceVoice: id })
  const result = node.render(250)
  expect(result.error).toBeGreaterThan(1)
  expect(result.l).toBe(result.r)
})
it('changes requested bands, separates ears and protects mono', () => {
  const tone = (p: Partial<ListeningPrefs>, f: number) => {
    const n = stage()
    n.set(p)
    return n.render(f)
  }
  const ref = tone({}, 50)
  expect(tone({ subBass: 100 }, 50).l).toBeGreaterThan(2.8 * ref.l)
  expect(tone({ subBass: 100 }, 3000).l).toBeLessThan(1.1 * ref.l)
  expect(tone({ fidelity: 100 }, 12000).l).toBeGreaterThan(1.4 * ref.l)
  expect(tone({ punch: 80 }, 440).error).toBeGreaterThan(5)
  const ears = tone({ earEnabled: true, earCurve: [0, 0, 0, 4, 0, 0, 0, 0, 0, -4, 0, 0] }, 1000)
  expect(ears.l / ears.r).toBeGreaterThan(5)
  expect(tone({ surround: 100 }, 440).diff).toBeGreaterThan(1)
  expect(tone({ surround: 100, mono: true }, 440).diff).toBe(0)
  expect(tone({ surround: 100, pan: 1 }, 440).diff).toBe(0)
  expect(tone(sceneFor('auto').patch, 45).l).toBeLessThan(
    tone({ ...sceneFor('auto').patch, soundScene: 'off' }, 45).l
  )
})
it.each([125, 250, 500, 1000, 3000, 8000])('matches the personal control gain at %i Hz', (freq) => {
  const i = [125, 250, 500, 1000, 3000, 8000].indexOf(freq)
  const earCurve = Array(12).fill(0)
  earCurve[i] = 4
  earCurve[i + 6] = -4
  const node = stage()
  node.set({ earCurve, earEnabled: true })
  const { l, r } = node.render(freq)
  expect(10 * Math.log10(l / r)).toBeCloseTo(8, 1)
})

it.each([44100, 48000, 96000, 192000])(
  'limits overload and clears delay history on seek at %i Hz',
  (rate) => {
    const node = stage(rate)
    const max = { ...sceneFor('hall').patch, subBass: 100, fidelity: 100, surround: 100, punch: 100 }
    node.set(max)
    const v = node.render(63, 2, 64, true)
    expect(v.peak).toBeGreaterThan(0.9)
    expect(v.peak).toBeLessThan(0.981)
    node.set(max, true)
    expect(node.render(440, 0, 150).peak).toBe(0)
  }
)

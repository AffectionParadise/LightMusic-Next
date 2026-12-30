import { expect, it, vi } from 'vitest'
import { ambientBudget, ambientEnvelope, ambientFrameDue } from '../../src/core/ambientMotion'
import { readEnergy, silence } from '../../src/core/spectrumEnergy'
import { attachSpectrum, shareSpectrum } from '../../src/renderer/src/audio/spectrumBus'
import { ambientLink, clockEnergy } from '../../src/renderer/src/lib/ambientLink'
import { commandSchema } from '../../src/main/commands'
import {
  light,
  linkedPicture,
  picture,
  recipe,
  scenePicture,
  togglePictureLink
} from '../../src/shared/appearance'

const loud = { bass: 1, body: 1, air: 1 }
const full = { ...light, linkAmount: 100 }

it.each([44100, 48000, 96000, 192000])(
  'maps physical bands independently of the display at %i Hz',
  (rate) => {
    const n = rate > 96000 ? 4096 : rate > 48000 ? 2048 : 1024
    const bins = new Uint8Array(n)
    const out = silence()
    for (const [hz, name] of [
      [100, 'bass'],
      [880, 'body'],
      [6000, 'air']
    ] as const) {
      bins.fill(0)
      bins[Math.round((hz * 2 * n) / rate)] = 255
      expect(readEnergy(out, bins, rate)).toBe(out)
      expect(out[name]).toBeGreaterThan(0.1)
      expect(out).toEqual({ ...silence(), [name]: out[name] })
    }
    expect(readEnergy(out, bins.fill(255), rate)).toEqual(loud)
    bins.fill(12)
    bins[0] = bins[n - 1] = 255
    expect(readEnergy(out, bins, rate)).toEqual(silence())
  }
)

it('clears a previous frame on invalid or missing measurements', () => {
  const out = { ...loud }
  for (const bins of [[], [1], [NaN, -1, 256, Infinity], new Uint8Array(17000).fill(255)]) {
    expect(readEnergy(out, bins, 48000)).toEqual(silence())
  }
  expect(readEnergy(out, new Uint8Array(512).fill(255), NaN)).toEqual(silence())
})

it('limits short impulses and ignores time accumulated in the background', () => {
  const slow = ambientEnvelope()
  const quick = ambientEnvelope()
  slow.advance(loud, 1 / 30, { ...full, linkResponse: 'smooth' })
  quick.advance(loud, 1 / 30, { ...full, linkResponse: 'fast' })
  expect(quick.bands.bass).toBeGreaterThan(slow.bands.bass)
  expect(quick.bands.air).toBeLessThan(quick.bands.bass)
  expect(quick.bands.bass).toBeLessThan(0.14)
  quick.advance(loud, 30, full)
  expect(quick.bands.bass).toBeLessThan(0.4)
  quick.reset()
  expect(quick.active).toBe(false)
  expect(quick.bands).toEqual(silence())
})

it('keeps envelopes stable across refresh rates and releases to exact silence', () => {
  function level(fps: number) {
    const curve = ambientEnvelope()
    for (let i = 0; i < fps; i++) curve.advance(loud, 1 / fps, full)
    expect(curve.active).toBe(true)
    const motion = curve.motion
    for (let i = 0; i < fps * 4; i++) curve.advance(undefined, 1 / fps, full)
    expect(curve.active).toBe(false)
    expect(curve.motion).toBe(0)
    return motion
  }
  expect(level(30)).toBeCloseTo(level(60), 2)
  expect(level(12)).toBeCloseTo(level(60), 2)
})

it.each([12, 24, 30, 60])('对数电平的窄幅强弱变化可见，持续音和静音不会自行脉动（每秒 %i 帧）', fps => {
  const curve = ambientEnvelope()
  const signal = { bass: 0.64, body: 0.5, air: 0.26 }
  const tick = () => curve.advance(signal, 1 / fps, full)
  for (let i = 0; i < fps * 2; i++) tick()
  expect(curve.response).toEqual(signal)
  const peak = { bass: 0.74, body: 0.54, air: 0.31 }
  for (let i = 0; i < fps / 3; i++) {
    const last = curve.motion
    curve.advance(peak, 1 / fps, full)
    expect(curve.motion - last).toBeLessThanOrEqual(2.8 / fps + 1e-6)
  }
  expect(curve.motion).toBeGreaterThan(0.87)
  expect(curve.response.body).toBeGreaterThan(0.63)
  expect(curve.response.air).toBeGreaterThan(0.4)
  expect(curve.bands.bass).toBeLessThanOrEqual(peak.bass)
  for (let i = 0; i < 6 * fps; i++) tick()
  expect(curve.motion).toBeCloseTo(signal.bass, 2)
  for (let i = 0; i < 4 * fps; i++) curve.advance(undefined, 1 / fps, full)
  expect(curve.response).toEqual(silence())
  expect(curve.active).toBe(false)
  curve.advance(loud, 1 / fps, full)
  curve.reset()
  tick()
  expect(curve.response.bass).toBeCloseTo(curve.bands.bass)
})

it('separates gain and styles without jumping or moving on high notes', () => {
  const curve = ambientEnvelope()
  for (let i = 0; i < 45; i++) curve.advance(loud, 1 / 30, { ...full, linkStyle: 'glow' })
  expect(curve.light).toBe(1)
  expect(curve.motion).toBe(0)
  const pulse = { ...full, linkStyle: 'pulse' } as const
  curve.advance(loud, 1 / 30, pulse)
  expect(curve.light).toBeGreaterThan(0.8)
  for (let i = 0; i < 60; i++) curve.advance(loud, 1 / 30, pulse)
  expect(curve.light).toBe(0)
  expect(curve.motion).toBe(1)
  for (let i = 0; i < 120; i++) curve.advance({ ...loud, bass: 0 }, 1 / 30, full)
  expect(curve.motion).toBe(0)
  for (let i = 0; i < 60; i++) curve.advance(loud, 1 / 30, { ...full, linkAmount: 0 })
  expect(curve.light).toBe(0)
  expect(curve.active).toBe(false)
})

it('backs off under sustained load, recovers with hysteresis and respects lower limits', () => {
  const budget = ambientBudget(60, false)
  expect(budget(0, 0)).toBe(1000 / 30)
  expect(budget(70, 70)).toBe(1000 / 30)
  expect(budget(140, 70)).toBe(1000 / 30)
  expect(budget(210, 70)).toBe(1000 / 15)
  expect(budget(2650, 67)).toBe(1000 / 15)
  expect(budget(2720, 67)).toBe(1000 / 30)
  expect(ambientBudget(60, true)(1000, 1000)).toBe(1000 / 12)
  expect(ambientBudget(10, true)(0, 0)).toBe(100)
})

it('连续阻塞跨过多个恢复周期仍保持降档，主动跳帧后才恢复', () => {
  const budget = ambientBudget(60, false)
  for (let i = 1; i <= 100; i++) {
    expect(budget(i * 70, 70, 70)).toBe(1000 / (i < 3 ? 30 : 15))
  }
  expect(budget(9000, 67, 16)).toBe(1000 / 15)
  expect(budget(9600, 67, 16)).toBe(1000 / 30)
  expect(budget(10200, 600, 600)).toBe(1000 / 30)
  expect(budget(10800, 600, 600)).toBe(1000 / 30)
  expect(budget(11400, 600, 600)).toBe(1000 / 15)
})

function audioGraph() {
  const measure = vi.fn((bins: Uint8Array) => bins.fill(255))
  const context = {
    state: 'running',
    sampleRate: 48000,
    createAnalyser: vi.fn(() => ({ frequencyBinCount: 1024, getByteFrequencyData: measure }))
  }
  const source = { context, connect: vi.fn(), disconnect: vi.fn() }
  return { source, context, measure, graph: source as unknown as AnalyserNode }
}

it.each([[60, 24], [144, 30], [120, 15], [90, 12]])('在 %i Hz 下同屏画布按相同的 %i 帧时隙采样', (hz, fps) => {
  const collect = (from: number) => {
    const times = []
    let last = 0
    for (let i = from; i < 5 * hz; i++) {
      const now = i * 1000 / hz
      if (!ambientFrameDue(now, last, 1000 / fps)) continue
      if (i >= hz) times.push(i)
      last = now
    }
    return times
  }
  const page = collect(1)
  expect(page).toHaveLength(fps * 4)
  expect(collect(7)).toEqual(page)
  expect(ambientFrameDue(1001, 999, 1000 / fps)).toBe(false)
})

it('双画布共用分析器，只有播放页消费节拍，失去时钟和负载降级后延续基础光效', () => {
  const page = ambientLink(12, 30, false)
  const preview = ambientLink(12, 30, false)
  const fallback = clockEnergy()
  const { graph, source, measure } = audioGraph()
  measure.mockImplementation(bins => bins.fill(140))
  const clock = vi.fn<() => number | undefined>(() => 1)
  const detach = attachSpectrum(graph, t => t === 12, clock)
  const data = { beatTimes: [1] }
  try {
    for (let n = 1; n <= 40; n++) {
      page.sample(n * 34, 1 / 30, true, full, fallback, data)
      preview.sample(n * 34, 1 / 30, true, full, fallback)
    }
    expect(measure).toHaveBeenCalledTimes(40)
    expect(page.enhanced).toBe(true)
    expect(preview.enhanced).toBe(false)
    expect(page.envelope.bands.bass).toBeGreaterThan(preview.envelope.bands.bass)
    expect(page.envelope.bands.body).toBe(preview.envelope.bands.body)
    clock.mockReturnValue(undefined)
    page.sample(1400, 1 / 30, true, full, fallback, data)
    expect(page.enhanced).toBe(false)
    clock.mockReturnValue(1)
    page.sample(1467, 1 / 15, true, full, fallback)
    expect(page.enhanced).toBe(false)
    expect(page.envelope.active).toBe(true)
    page.sample(1501, 1 / 30, true, full, fallback, data)
    expect(page.enhanced).toBe(true)
    expect(source.connect).toHaveBeenCalledOnce()
  } finally {
    page.reset()
    preview.reset()
    detach()
  }
})

it('等待音频图时不拖延新图接入，换歌释放旧订阅并延续光效', () => {
  const link = ambientLink(1, 30, false)
  const fallback = clockEnergy()
  link.sample(1, 1 / 30, true, full, fallback)
  const { graph, source, measure } = audioGraph()
  let token = 1
  const detach = attachSpectrum(graph, t => t === token)
  try {
    for (let n = 1; n <= 8; n++) link.sample(33 * n, 1 / 30, true, full, fallback)
    expect(measure).toHaveBeenCalledTimes(8)
    const before = link.envelope.motion
    expect(before).toBeGreaterThan(0)
    link.setSession(2)
    link.setSession(2)
    expect(source.disconnect).toHaveBeenCalledTimes(1)
    expect(link.sample(300, 1 / 30, true, full, fallback)).toBe(false)
    expect(measure).toHaveBeenCalledTimes(8)
    expect(link.envelope.motion).toBeGreaterThan(before * 0.8)
    token = 2
    expect(link.sample(333, 1 / 30, true, full, fallback)).toBe(true)
    expect(measure).toHaveBeenCalledTimes(9)
    measure.mockImplementation((bins: Uint8Array) => bins.fill(0))
    expect(link.sample(366, 1 / 30, true, full, fallback)).toBe(false)
    expect(link.envelope.active).toBe(true)
    expect(link.sample(400, 1 / 30, false, full, fallback)).toBe(false)
  } finally {
    link.reset()
    detach()
  }
  expect(source.disconnect).toHaveBeenCalledTimes(2)
})

it('背景预览只借用同会话的近期能量或既有时钟，不打开或延长播放分析器', () => {
  const { graph, source, context, measure } = audioGraph()
  const remove = attachSpectrum(graph, () => true, () => 1.1)
  const page = ambientLink(1, 60, false)
  const preview = ambientLink(1, 60, false, true)
  const clock = clockEnergy()
  const sample = (now: number) => preview.sample(now, 0.03, true, full, clock, { beatTimes: [1] })
  try {
    expect(sample(1)).toBe(false)
    clock.update(Array(512).fill(255), 48000, 10)
    expect(sample(12)).toBe(true)
    expect(context.createAnalyser).not.toHaveBeenCalled()
    clock.update(undefined, 48000, 13)
    page.sample(16, 0.03, true, full, clock, { beatTimes: [1] })
    expect(sample(17)).toBe(true)
    expect(preview.enhanced).toBe(false)
    preview.setSession(2)
    expect(sample(18)).toBe(false)
    preview.setSession(1)
    expect(sample(500)).toBe(false)
    page.reset()
    expect(source.disconnect).toHaveBeenCalledOnce()
    expect(sample(501)).toBe(false)
    expect(measure).toHaveBeenCalledOnce()
  } finally {
    preview.reset()
    page.reset()
    remove()
  }
})

it('shares one read per frame with the bars and releases only the last consumer', () => {
  const { graph, measure, source, context } = audioGraph()
  const remove = attachSpectrum(graph, (t) => t === 1)
  const bars = shareSpectrum(1)!
  const preview = shareSpectrum(1)!
  try {
    expect(source.connect).toHaveBeenCalledTimes(1)
    expect(bars.read(1)?.[4]).toBe(255)
    expect(preview.energy(1)).toEqual(loud)
    expect(measure).toHaveBeenCalledTimes(1)
    bars.close()
    bars.close()
    expect(bars.read(2)).toBeUndefined()
    expect(source.disconnect).not.toHaveBeenCalled()
    expect(preview.energy(2)).toEqual(loud)
    expect(measure).toHaveBeenCalledTimes(2)
    context.state = 'suspended'
    expect(preview.energy(3)).toBeUndefined()
  } finally {
    bars.close()
    preview.close()
    remove()
  }
  expect(source.disconnect).toHaveBeenCalledTimes(1)
})

it('discards stale graphs and sessions even within the same animation frame', () => {
  const { graph } = audioGraph()
  const remove = attachSpectrum(graph, (t) => t === 1)
  const old = shareSpectrum(1)!
  expect(old.energy(10)).toEqual(loud)
  const detach = attachSpectrum(graph, (t) => t === 2)
  const late = shareSpectrum(1)!
  const fresh = shareSpectrum(2)!
  try {
    remove()
    expect(old.energy(10)).toBeUndefined()
    expect(late.energy(10)).toBeUndefined()
    old.close()
    expect(fresh.energy(10)).toEqual(loud)
  } finally {
    detach()
    old.close()
    late.close()
    fresh.close()
  }
  expect(shareSpectrum(2)).toBeUndefined()
})

it('uses fresh clock bins during device failure, with no retry storm or stale hold', () => {
  const { context, graph } = audioGraph()
  context.createAnalyser.mockImplementation(() => {
    throw new Error('closed')
  })
  const remove = attachSpectrum(graph, () => true)
  const link = ambientLink(1, 60, false)
  const clock = clockEnergy()
  try {
    clock.update(Array(512).fill(255), 48000, 10)
    link.sample(20, 0.03, true, full, clock)
    expect(link.envelope.active).toBe(true)
    expect(shareSpectrum(1)).toBeUndefined()
    expect(context.createAnalyser).toHaveBeenCalledTimes(1)
    expect(clock.sample(359)).toEqual(loud)
    expect(clock.sample(360)).toBeUndefined()
    clock.update(undefined, 48000, 361)
    expect(clock.sample(361)).toBeUndefined()
    for (let i = 0; i < 60; i++) link.sample(400 + i * 70, 0.07, false, full, clock)
    expect(link.envelope.active).toBe(false)
  } finally {
    link.reset()
    remove()
  }
})

it('keeps legacy rhythm, independent scenes, resets and static mode consistent', () => {
  const old = { ...picture, motion: 'audio' } as const
  const state = { prefs: picture, scenes: { home: old, player: light } }
  expect(scenePicture(state, 'visual')).toMatchObject({
    linkStyle: 'blend',
    linkResponse: 'balanced',
    linkAmount: 55
  })
  expect(linkedPicture(scenePicture(state, 'visual'))).toBe(true)
  expect(linkedPicture(scenePicture(state, 'player'))).toBe(false)
  const enabled = { ...light, ...togglePictureLink(light, true) }
  expect(linkedPicture(enabled)).toBe(true)
  expect({ ...enabled, ...togglePictureLink(enabled, false) }).toEqual(light)
  expect(linkedPicture({ ...picture, spectrumLink: true })).toBe(false)
  expect(togglePictureLink(picture, true).motion).toBe('audio')
  expect(togglePictureLink(old, false).motion).toBe('still')
  expect(linkedPicture(recipe(enabled, 2))).toBe(false)
  expect(linkedPicture(recipe(enabled, 5))).toBe(true)
})

it('validates scene tuning on IPC and still accepts old pictures', () => {
  const saved = { ...light, linkStyle: undefined, linkAmount: NaN, linkResponse: undefined }
  expect(scenePicture({ prefs: picture, scenes: { home: saved } }, 'player')).toMatchObject({
    linkStyle: 'blend',
    linkAmount: 55,
    linkResponse: 'balanced'
  })
  const valid = (value: unknown) =>
    commandSchema.safeParse({ type: 'picture', key: 'player', value }).success
  expect(valid(picture)).toBe(true)
  expect(valid({ ...full, spectrumLink: true, linkStyle: 'glow', linkResponse: 'fast' })).toBe(true)
  for (const bad of [
    { spectrumLink: 1 },
    { linkStyle: 'unknown' },
    { linkResponse: false },
    { linkAmount: -1 },
    { linkAmount: 101 },
    { linkAmount: NaN }
  ])
    expect(valid({ ...full, ...bad })).toBe(false)
})

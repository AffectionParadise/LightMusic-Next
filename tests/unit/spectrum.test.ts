import { it, expect } from 'vitest'
import {
  envelope,
  filters,
  levels,
  nextFrame,
  spectrumId,
  spectrumRates,
  spectrumTypes
} from '../../src/core/spectrum'
import { update } from '../../src/main/preferences/preferences'
import { defaults } from '../../src/shared/model'
import { decode } from '../../src/core/legacy'
import { commandSchema } from '../../src/main/commands'
it('keeps the eight legacy style IDs and validates colors', () => {
  spectrumTypes.forEach((style, i) => {
    expect(spectrumId(i)).toBe(style)
    expect(
      decode(Buffer.from(JSON.stringify({ history: [], spectrumStyle: String(i) })), false).prefs
        .spectrumType
    ).toBe(style)
  })
  expect(spectrumId(-1)).toBe('ground')
  const draft = {
    type: 'copyTheme',
    id: 'default',
    name: 'theme',
    mode: 'DARK',
    image: true,
    accent: '#113377',
    textPrimary: '#ffffff',
    spectrum: '#badbad',
    lyricHighlight: '#33aa55',
    background: '#131313'
  }
  expect(commandSchema.safeParse(draft).success).toBe(true)
  expect(commandSchema.safeParse({ ...draft, background: 'url(file:///tmp/image)' }).success).toBe(false)
})
it('preserves energy across Mel filters at different view widths and separates tones', () => {
  const bands = filters()
  expect(bands).toHaveLength(96)
  for (const n of [2, 38, 65, 120, 180]) {
    expect(levels(bands, [], n)).toEqual(Array(n).fill(0))
    expect(levels(bands, Array(512).fill(255), n).every((x) => Math.abs(1 - x) < 1e-9)).toBe(true)
  }
  function peak(freq: number) {
    const bins = Array(512).fill(0)
    bins[Math.round((freq * 1024) / 44100)] = 255
    const result = levels(bands, bins, 96)
    expect(Math.max(...result)).toBeGreaterThan(0)
    return result.indexOf(Math.max(...result))
  }
  expect(peak(880)).toBeGreaterThan(peak(440))
})
it('places a tone in the same band across audio devices and reuses buffers', () => {
  const out = Array(96).fill(0)
  const scratch = new Float32Array(96)
  for (const [rate, size] of [
    [44100, 2048],
    [48000, 2048],
    [96000, 4096],
    [192000, 8192]
  ]) {
    const bins = new Uint8Array(size / 2)
    bins[Math.round((1000 * size) / rate)] = 255
    expect(levels(filters(10000, rate, size), bins, 96, out, scratch)).toBe(out)
    expect(Math.abs(out.indexOf(Math.max(...out)) - 29)).toBeLessThan(2)
  }
})
it('follows the display or limits frames without skipping every other refresh', () => {
  const p = { ...defaults }
  for (const fps of spectrumRates) {
    update(p, { spectrumFps: fps })
    expect(p.spectrumFps).toBe(fps)
    for (const hz of [60, 120, 144, 165, 240, 300]) {
      let due = 0,
        frames = 0
      for (let tick = 0; tick < hz; tick++) {
        const now = (1000 * tick) / hz
        if (now + 0.25 < due) continue
        due = nextFrame(now, due, fps)
        frames++
      }
      expect(frames).toBe(Math.min(hz, fps || hz))
    }
  }
  for (const invalid of [-1, 75.5, 9999, '120', NaN]) {
    update(p, { spectrumFps: invalid })
    expect(p.spectrumFps).toBe(240)
  }
})
it('keeps attack, decay and peak timing consistent at 30 to 240 Hz', () => {
  for (const hz of [30, 60, 120, 240]) {
    const e = envelope(1)
    for (let i = 0; i < hz / 10; i++) e.advance([1], 1 / hz, true)
    const top = 1 - Math.exp(-0.1 / 0.024)
    expect(e.bars[0]).toBeCloseTo(top, 5)
    for (let i = 0; i < hz / 10; i++) e.advance([0], 1 / hz, true)
    expect(e.peaks[0]).toBeCloseTo(top, 5)
    expect(e.bars[0]).toBeCloseTo(top * Math.exp(-0.1 / 0.145), 5)
    for (let i = 0; i < hz / 10; i++) e.advance([0], 1 / hz, true)
    expect(e.peaks[0]).toBeCloseTo(top - 0.06 * 1.2, 5)
    expect(e.advance([0], 1, true)).toBeLessThan(0.006)
  }
})

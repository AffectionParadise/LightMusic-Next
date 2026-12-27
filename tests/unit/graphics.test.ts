import { it, expect } from 'vitest'
import { mkdtempSync, rmSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { empty } from '../../src/shared/model'
import { graphicsDefaults, motionPlan, renderRates, pixelScales } from '../../src/shared/graphics'
import { update } from '../../src/main/preferences/preferences'
import { activeAdapter, adapterReader, gpuStartup } from '../../src/main/preferences/graphics'

it('loads old preferences without erasing settings and rejects malformed graphics flags', () => {
  const prefs = empty().prefs
  update(prefs, { reduceListMotion: true })
  expect(prefs).toMatchObject(graphicsDefaults)
  update(prefs, {
    visualizerFps: 59,
    lyricRenderScale: 1.1,
    lyricAntialias: 'blur',
    gpuPreference: '--other',
    glowQuantize: 'yes',
    stillHome: 1,
    staticLyrics: 'true'
  })
  expect(prefs).toMatchObject(graphicsDefaults)
  for (const visualizerFps of renderRates)
    for (const lyricRenderScale of pixelScales) {
      update(prefs, { visualizerFps, lyricRenderScale })
      expect(prefs).toMatchObject({ visualizerFps, lyricRenderScale })
    }
})
it('keeps manual surface choices through system, global and energy overrides', () => {
  const prefs = empty().prefs
  update(prefs, { reduceOverlays: true, visualizerFps: 90, reduceFeedback: true })
  const before = structuredClone(prefs)
  expect(motionPlan(prefs, true)).toMatchObject({
    forced: true,
    settings: true,
    collections: true,
    feedback: true,
    lyrics: true
  })
  expect(motionPlan(prefs, false)).toMatchObject({
    forced: false,
    settings: false,
    overlays: true,
    feedback: true,
    backdrop: false,
    fps: 90
  })
  expect(prefs).toEqual(before)
  update(prefs, { followSystemMotion: false, powerSave: true })
  expect(motionPlan(prefs, true)).toMatchObject({ forced: false, settings: false, lyrics: false, fps: 30 })
  update(prefs, { reduce: true, visualizerFps: 24 })
  expect(motionPlan(prefs, false)).toMatchObject({ reduce: true, settings: true, lyrics: true, fps: 24 })
})
it('reports only the marked active adapter, with a bounded PCI fallback', () => {
  const other = { active:false, deviceString:'Not in use' }
  expect(activeAdapter({ gpuDevice:[other,{active:true, deviceString:'Adapter B'}] })).toBe('Adapter B')
  expect(activeAdapter({ gpuDevice:[other,{active:true,vendorId:1,deviceId:16}] })).toBe('0x0001 · 0x0010')
  for(const invalid of [null,{}, { gpuDevice:[other] }, { gpuDevice:[{active:true,deviceString:'file:///local'}] },
    { gpuDevice:[{active:1,deviceString:'invalid'}] }]) expect(activeAdapter(invalid)).toBe('')
})
it('queries the GPU on request, coalesces reads, retries failure and forgets an exited process', async () => {
  let n = 0
  const reader = adapterReader(async () => {
    if (++n === 1) throw Error('Unavailable')
    return { gpuDevice:[{active:true,deviceString:'Adapter '+n}] }
  })
  expect(n).toBe(0)
  expect(await Promise.all([reader.get(),reader.get()])).toEqual(['',''])
  expect(await reader.get()).toBe('Adapter 2')
  expect(await reader.get()).toBe('Adapter 2')
  reader.invalidate()
  expect(await reader.get()).toBe('Adapter 3')
})

it('applies only supported Windows adapter switches on the next launch and respects explicit overrides', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lm-graphics-'))
  try {
    const used: string[] = []
    const cli = {
      hasSwitch: (name: string) => used.includes(name),
      appendSwitch: (name: string) => {
        used.push(name)
      }
    }
    const first = gpuStartup(dir, cli, 'win32')
    expect(first.active).toBe('auto')
    first.sync('high-performance')
    expect(gpuStartup(dir, cli, 'linux').active).toBe('auto')
    expect(used).toEqual([])
    const next = gpuStartup(dir, cli, 'win32')
    expect(next.override).toBe(false)
    expect(used).toEqual(['force_high_performance_gpu'])
    next.sync('low-power')
    expect(gpuStartup(dir, cli, 'win32').override).toBe(true)
    expect(gpuStartup(dir, cli, 'win32').active).toBe('high-performance')
    used.length = 0
    const last = gpuStartup(dir, cli, 'win32')
    expect(used).toEqual(['force_low_power_gpu'])
    last.sync('auto')
    used.length = 0
    expect(gpuStartup(dir, cli, 'win32').active).toBe('auto')
  } finally {
    rmSync(join(dir, 'render-gpu'), { force: true })
    rmdirSync(dir)
  }
})

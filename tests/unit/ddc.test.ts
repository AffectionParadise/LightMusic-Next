import { afterEach, it, expect, vi } from 'vitest'
import { mkdtempSync, rmSync, existsSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ddcDb, ddcSize, ddcSections, ddcPlan, parseVdc, validDdcId } from '../../src/shared/ddc'
import { ddcService } from '../../src/main/preferences/ddcLibrary'
import { update } from '../../src/main/preferences/preferences'
import { defaults } from '../../src/shared/model'
import { resetTrackEffects } from '../../src/shared/effects'

const files: string[] = []
function profile() {
  const p = mkdtempSync(join(tmpdir(), 'lm-ddc-'))
  files.push(p)
  return p
}
afterEach(() => {
  for (const p of files.splice(0)) rmSync(p, { recursive: true, force: true })
})
const flat = '1,0,0,0,0'
const text = '# custom\r\nSR_44100:' + flat + '\r\nSR_48000:' + flat
it('reads additive feedback pairs and rejects invalid or dangerous profiles', () => {
  expect(ddcSections('1,0,0,0.8,-0.5')).toEqual([1, 0, 0, -0.8, 0.5])
  for (const bad of [
    '1,,0,0,0',
    '1,2',
    '1,0,0,1,0',
    '1,0,0,0,-1',
    '1,0,0,-1.5,0.4',
    '1,0,NaN,0,0',
    '1e500,0,0,0,0',
    Array(17).fill(flat).join(',')
  ])
    expect(() => ddcSections(bad)).toThrow()
  for (const bad of [
    '',
    'SR_44100:' + flat,
    text + ',' + flat,
    text + '\nSR_48000:' + flat,
    text.replace(flat, '1,0,0,0.9999,0')
  ])
    expect(() => parseVdc(bad)).toThrow()
  expect(parseVdc(text).at44).toHaveLength(5)
  const p = structuredClone(defaults)
  update(p, { ddcId: 'stock:123', ddcEnabled: true, ddcHeadroom: false })
  update(p, { ddcId: '../../test', ddcEnabled: 'yes', ddcHeadroom: 123 })
  resetTrackEffects(p)
  expect(p).toMatchObject({ ddcId: 'stock:123', ddcEnabled: true, ddcHeadroom: false })
})
it('stores personal curves separately, rejects impostors and recovers from a broken stock file', async () => {
  const dir = profile(),
    fetch = vi.fn()
  const library = ddcService(dir, fetch)
  for (const req of [
    'invalid',
    null,
    { action: 'import', bytes: new Uint8Array(ddcSize) },
    { action: 'vdc', text, name: '../profile.vdc' },
    { action: 'forget', id: '../test' },
    { action: 'vdc', text: 'bad', name: 'a.vdc' }
  ]) {
    expect(await library(req)).toEqual({ error: 'invalid' })
  }
  expect(existsSync(join(dir, 'ddc'))).toBe(false)
  const good = { action: 'vdc', name: 'A.vdc', text }
  const reply = await library(good)
  if (!('added' in reply)) throw Error('Import failed')
  expect(validDdcId(reply.added)).toBe(true)
  expect(await library(good)).toEqual(reply)
  writeFileSync(join(dir, 'ddc', 'ViPERDDC.db'), Buffer.alloc(ddcSize))
  const restored = ddcService(dir, fetch)
  expect(await restored('load')).toMatchObject({ entries: reply.entries, damaged: true })
  expect(await restored('remove')).toMatchObject({ entries: reply.entries, damaged: false })
  expect(await restored({ action: 'forget', id: reply.added })).toMatchObject({ entries: [] })
  expect(fetch).not.toHaveBeenCalled()
})
it('stops a canceled transfer and rejects oversized or substituted downloads', async () => {
  const dir = profile()
  const interrupted = ddcService(dir, async () => {
    throw Error('Not reached')
  })
  const task = interrupted('download')
  await interrupted('cancel')
  expect(await task).toEqual({ error: 'canceled' })
  let calls = 0
  const service = ddcService(dir, async () => new Response(new Uint8Array(ddcSize + (calls++ ? 0 : 1))))
  expect(await service('download')).toEqual({ error: 'network' })
  expect(calls).toBe(2)
  expect(existsSync(join(dir, 'ddc'))).toBe(false)
})

function peak(rate: number, frequency: number, db: number) {
  const w = (2 * Math.PI * frequency) / rate,
    A = 10 ** (db / 40),
    alpha = Math.sin(w) / 2,
    d = 1 + alpha / A,
    m = (-2 * Math.cos(w)) / d
  return [(1 + alpha * A) / d, m, (1 - alpha * A) / d, m, (1 - alpha / A) / d]
}
it.each([44100, 48000, 88200, 96000, 192000])(
  'preserves the specified peak and selects the right sample-rate family at %i Hz',
  (rate) => {
    const row = {
      id: 'stock:1',
      brand: 'Test',
      model: 'Test',
      at44: peak(44100, 5000, 6),
      at48: peak(48000, 5000, 9)
    }
    const plan = ddcPlan(row, rate, true)!
    const expected = rate % 44100 === 0 ? 6 : 9
    expect(ddcDb(plan.coefficients, 5000, rate)).toBeCloseTo(expected, 5)
    expect(plan.trim).toBe(-expected)
    expect(ddcPlan(row, rate, false)!.gain).toBe(1)
    if (rate === 44100 || rate === 48000)
      expect(plan.coefficients).toBe(rate === 44100 ? row.at44 : row.at48)
    expect(ddcPlan({ ...row, at48: [0.1, 0, 0, -0.9, 0] }, 96000, true)).toBeNull()
  }
)

if (process.env.LIGHTMUSIC_DDC_DB)
  it('verifies the complete upstream snapshot through the production reader', async () => {
    const dir = profile(),
      bytes = readFileSync(process.env.LIGHTMUSIC_DDC_DB!)
    const service = ddcService(dir, async () => new Response(bytes))
    const result = await service('download')
    if (!('entries' in result)) throw Error(result.error)
    expect(new Set(result.entries.map((e) => e.brand)).size).toBe(41)
    expect(new Set(result.entries.map((e) => e.id)).size).toBe(446)
    for (const entry of result.entries)
      for (const rate of [44100, 48000, 88200, 96000, 192000]) {
        const plan = ddcPlan(entry, rate, true)
        if (!plan || plan.peak + plan.trim > 0.00001) throw Error(entry.id + ' @ ' + rate)
      }
    const changed = Buffer.from(bytes)
    changed[changed.length - 1] ^= 1
    expect(await service({ action: 'import', bytes: changed })).toEqual({ error: 'invalid' })
    const offline = ddcService(dir, vi.fn())
    expect(await offline('load')).toEqual(result)
  })

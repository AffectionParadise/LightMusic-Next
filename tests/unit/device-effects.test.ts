import { expect, it } from 'vitest'
import { DeviceEffects } from '../../src/main/preferences/deviceEffects'
import { browserEndpoint, routeKey } from '../../src/shared/deviceEffects'
import { defaults, empty } from '../../src/shared/model'

const a = 'browser:phones'
const b = 'browser:monitors'
const native = '{0.0.0.00000000}.{11111111-1111-1111-1111-111111111111}'
function rig() {
  const s = empty()
  const fx = new DeviceEffects()
  const report = (id: string | null, label = 'Studio') =>
    fx.handle(s, { action: 'report', route: routeKey(s), device: id ? { id, label } : null })
  const bind = (id: string) => fx.handle(s, { action: 'bind', id })
  return { fx, s, p: s.prefs, report, bind }
}

it('matches a default alias to one physical output without binding labels or session group IDs', () => {
  const rows = [
    { deviceId: 'default', label: 'System', groupId: 'one' },
    { deviceId: 'phones', label: 'Studio', groupId: 'one' },
    { deviceId: 'monitors', label: 'Studio', groupId: 'two' }
  ]
  expect(browserEndpoint(rows, '')).toEqual({ id: a, label: 'Studio' })
  expect(browserEndpoint(rows, 'monitors')?.id).toBe(b)
  rows[0].groupId = 'two'
  expect(browserEndpoint(rows, 'default')?.id).toBe(b)
  rows[0].groupId = ''
  expect(browserEndpoint(rows, '')).toBeNull()
  rows[0].groupId = rows[1].groupId = 'two'
  expect(browserEndpoint(rows, '')).toBeNull()
  expect(browserEndpoint(rows, 'lost')).toBeNull()
})

it('restores headphones and speaker correction per device and bypasses on an unbound output', () => {
  const { p, report, bind } = rig()
  report(a)
  Object.assign(p, { seatMode: 'headphones', seatPosition: 5 })
  expect(bind(a)).toBe(true)
  report(b)
  expect(p).toMatchObject({ seatMode: 'off', seatPosition: 7 })
  Object.assign(p, { seatMode: 'speakers', seatPosition: 14 })
  expect(bind(b)).toBe(true)
  report(a)
  expect(p).toMatchObject({ seatMode: 'headphones', seatPosition: 5 })
  report(b)
  expect(p).toMatchObject({ seatMode: 'speakers', seatPosition: 14 })
  report('browser:unbound')
  expect(p).toMatchObject({ seatMode: 'off', seatPosition: 7 })
})

it('never transfers a paused correction to a new output on resume', () => {
  const { s, p, fx, report, bind } = rig()
  report(a)
  Object.assign(p, { ddcEnabled: true, ddcId: 'stock:42' })
  bind(a)
  fx.handle(s, { action: 'toggle', enabled: false })
  expect(p.ddcEnabled).toBe(true)
  fx.handle(s, { action: 'toggle', enabled: true })
  report(b)
  expect(p.ddcEnabled).toBe(false)
})

it('recalls only explicit snapshots and keeps personal, level and playback controls intact', () => {
  const { s, fx, report, bind, p } = rig()
  expect(report(a)).toBe(true)
  Object.assign(p, {
    viperEnabled: true,
    viperBass: 6,
    ddcEnabled: true,
    ddcId: 'stock:42',
    eq: [3, ...Array(9).fill(0)]
  })
  expect(bind(a)).toBe(true)
  Object.assign(p, { viperBass: 9, volume: 0.32, effectsOn: false, rate: 48000, pitch: 3, limiter: true })
  p.eq[0] = 1
  expect(report(a, 'Renamed')).toBe(true)
  expect(p.viperBass).toBe(9)
  expect(report(b)).toBe(true)
  expect(p).toMatchObject({ viperEnabled: false, ddcEnabled: false, ddcId: '', eq: defaults.eq })
  p.viperBalance = 20
  expect(bind(b)).toBe(true)
  report(a)
  expect(p).toMatchObject({
    viperEnabled: true,
    viperBass: 6,
    ddcId: 'stock:42',
    ddcEnabled: true,
    volume: 0.32,
    effectsOn: false,
    rate: 48000,
    pitch: 3,
    limiter: true
  })
  expect(p.eq[0]).toBe(3)
  p.viperBass = 0
  fx.afterTrackReset(p)
  expect(p.viperBass).toBe(6)
  expect(fx.handle(s, { action: 'recall', id: b })).toBe(false)
  report(b)
  expect(p.viperBalance).toBe(20)
  expect(p.ddcEnabled).toBe(false)
  expect(fx.handle(s, { action: 'toggle', enabled: false })).toBe(true)
  report(a)
  expect(p.viperBalance).toBe(20)
  expect(fx.handle(s, { action: 'recall', id: a })).toBe(true)
  expect(p.viperBass).toBe(6)
  expect(fx.handle(s, { action: 'remove', id: a })).toBe(true)
  expect(p.viperBass).toBe(6)
  expect(fx.handle(s, { action: 'remove', id: b })).toBe(true)
  expect(s.deviceEffects).toMatchObject({ enabled: false, bindings: [] })
})

it('restores the last unlinked sound after restart, missing output and fallback, rejecting late reports', () => {
  const { s, fx, p, report, bind } = rig()
  const old = routeKey(s)
  p.nativeDevice = native
  p.output = 'exclusive'
  const id = 'native:' + native
  expect(report(a)).toBe(false)
  expect(report(id)).toBe(true)
  p.viperEnabled = true
  expect(bind(id)).toBe(true)
  s.outputFallback = true
  expect(bind(id)).toBe(false)
  expect(report(id)).toBe(false)
  expect(report(a)).toBe(true)
  expect(p.viperEnabled).toBe(false)
  p.stereo = 12
  s.outputFallback = false
  expect(fx.handle(s, { action: 'report', route: old, device: null })).toBe(false)
  report(id)
  expect(p.viperEnabled).toBe(true)
  const restart = rig()
  Object.assign(restart.p, structuredClone(p))
  restart.fx.load(JSON.parse(JSON.stringify(fx.save())))
  restart.s.deviceMissing = true
  expect(restart.report(null)).toBe(true)
  expect(restart.p).toMatchObject({ stereo: 12, viperEnabled: false })
  restart.s.deviceMissing = false
  restart.report(id)
  expect(restart.p.viperEnabled).toBe(true)
})

it('discards invalid IDs and untrusted keys when loading a library', () => {
  const { s, fx, p, report, bind } = rig()
  fx.load({
    enabled: true,
    bindings: [
      {
        id: a,
        label: 'A',
        settings: { viperBass: 6, volume: 0, device: 'other', output: 'exclusive', viperBands: [1] }
      },
      { id: 'browser:bad/path', label: 'B', settings: { viperBass: 4 } }
    ]
  })
  expect(fx.view().bindings).toEqual([{ id: a, label: 'A' }])
  expect(report('browser:bad/path')).toBe(false)
  expect(report(a)).toBe(true)
  expect(p).toMatchObject({
    volume: defaults.volume,
    device: '',
    output: 'browser',
    viperBass: 6,
    viperBands: defaults.viperBands
  })
  p.device = 'fixed'
  expect(report(b)).toBe(false)
  expect(bind(a)).toBe(false)
  expect(fx.handle(s, { action: 'toggle', enabled: true, extra: 1 })).toBe(false)
})

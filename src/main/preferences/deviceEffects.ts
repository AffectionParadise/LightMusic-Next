import { defaults, type Prefs, type State } from '../../shared/model'
import { sound } from '../../shared/effects'
import { ddcDefaults } from '../../shared/ddc'
import { endpointId, type Endpoint } from '../../shared/output'
import { maxBindings, routeKey, type DeviceEffectsView } from '../../shared/deviceEffects'
import { update } from './preferences'

// Device voicing excludes transport, global loudness, peak protection and
// personal hearing data. Saving an output must never change the route itself.
const globalKeys = new Set([
  'effectsOn',
  'pitch',
  'tape',
  'fade',
  'autoRate',
  'rate',
  'replay',
  'albumGain',
  'smartGain',
  'smartTarget',
  'limiter'
])
const keys = Object.keys({ ...sound, ...ddcDefaults, deviceVoice: 'flat' }).filter(
  (k) => !globalKeys.has(k)
) as (keyof Prefs)[]
const capture = (p: Prefs) =>
  structuredClone(Object.fromEntries(keys.map((k) => [k, p[k]]))) as Partial<Prefs>
type Binding = Endpoint & { settings: Partial<Prefs> }
function validId(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    (/^browser:[a-zA-Z0-9_+.=-]{1,256}$/.test(id) || (id.startsWith('native:') && endpointId(id.slice(7))))
  )
}
function endpoint(d: unknown): d is Endpoint {
  if (!d || typeof d !== 'object') return false
  const { id, label } = d as Endpoint
  return (
    validId(id) &&
    typeof label === 'string' &&
    !!label.trim() &&
    label.length <= 160 &&
    !/[\x00-\x1f]/.test(label)
  )
}

function restore(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const prefs = { ...defaults }
  const patch = Object.fromEntries(
    keys.filter((k) => Object.hasOwn(value, k)).map((k) => [k, Reflect.get(value, k)])
  )
  if (!Object.keys(patch).length) return
  update(prefs, patch)
  return capture(prefs)
}
export class DeviceEffects {
  private bindings = new Map<string, Binding>()
  private current?: Endpoint
  private route = ''
  private active?: string
  private enabled = false
  private previous?: Partial<Prefs>

  load(raw: unknown) {
    if (!raw || typeof raw !== 'object') return
    const { enabled, bindings, previous } = raw as Record<string, unknown>
    if (!Array.isArray(bindings)) return
    for (const row of bindings.slice(0, maxBindings)) {
      if (!endpoint(row)) continue
      const settings = restore(Reflect.get(row, 'settings'))
      if (settings) this.bindings.set(row.id, { id: row.id, label: row.label, settings })
    }
    this.enabled = enabled === true && !!this.bindings.size
    if (this.enabled) this.previous = restore(previous)
  }
  save() {
    return { enabled: this.enabled, bindings: [...this.bindings.values()], previous: this.previous }
  }
  view(): DeviceEffectsView {
    return {
      enabled: this.enabled,
      current: this.current,
      route: this.route,
      active: this.active,
      bindings: [...this.bindings.values()].map(({ id, label }) => ({ id, label }))
    }
  }
  private switch(p: Prefs) {
    const binding = this.enabled && this.current ? this.bindings.get(this.current.id) : undefined
    if (binding) {
      this.previous ??= capture(p)
      update(p, structuredClone(binding.settings))
    } else if (this.previous) {
      update(p, this.previous)
      this.previous = undefined
    }
    this.active = binding?.id
  }
  afterTrackReset(p: Prefs) {
    if (this.active) this.switch(p)
  }
  handle(s: State, raw: unknown): boolean {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false
    const { action, route, device, enabled, id } = raw as Record<string, unknown>
    const count = Object.keys(raw).length
    if (action === 'report') {
      if (count !== 3 || route !== routeKey(s) || s.mePlayback) return false
      if (device !== null) {
        if (!endpoint(device) || Object.keys(device).length !== 2) return false
        const p = s.prefs
        const native = p.output !== 'browser' && !s.outputFallback && !s.deviceMissing && p.nativeDevice
        if (native ? device.id !== 'native:' + native : !device.id.startsWith('browser:')) return false
        if (
          p.output === 'browser' &&
          !s.deviceMissing &&
          p.device &&
          !['default', 'communications'].includes(p.device) &&
          device.id !== 'browser:' + p.device
        )
          return false
      }
      const changed = this.current?.id !== device?.id || !this.route
      if (!changed && this.current?.label === device?.label && this.route === route) return false
      this.route = route
      this.current = device ?? undefined
      if (changed) this.switch(s.prefs)
    } else if (action === 'toggle') {
      if (count !== 2 || typeof enabled !== 'boolean' || !this.bindings.size || enabled === this.enabled)
        return false
      this.enabled = enabled
      if (enabled && this.route === routeKey(s)) {
        // A paused profile stays audible. Do not use its DDC as the baseline
        // for unknown devices when re-enabling on a linked output.
        if (this.current && this.bindings.has(this.current.id)) this.previous = capture(defaults)
        this.switch(s.prefs)
      }
      if (!enabled) {
        this.previous = undefined
        this.active = undefined
      }
    } else if (count === 2 && validId(id)) {
      if (action === 'remove') {
        if (!this.bindings.delete(id)) return false
        if (this.active === id) {
          this.previous = undefined
          this.active = undefined
        }
        if (!this.bindings.size) this.enabled = false
      } else {
        if (s.mePlayback || id !== this.current?.id || this.route !== routeKey(s)) return false
        if (action === 'bind') {
          if (!this.bindings.has(id) && this.bindings.size >= maxBindings) return false
          this.bindings.set(id, { ...this.current, settings: capture(s.prefs) })
          // When the first association is made the current settings already
          // belong to that device. Never copy its correction to an unknown one.
          this.previous ??= capture(defaults)
          this.enabled = true
          this.active = id
        } else if (action === 'recall' && this.bindings.has(id)) {
          this.enabled = true
          this.previous ??= capture(defaults)
          this.switch(s.prefs)
        } else return false
      }
    } else return false
    s.deviceEffects = this.view()
    return true
  }
}

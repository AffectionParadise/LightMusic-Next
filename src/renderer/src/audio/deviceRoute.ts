import { outputPreference } from '../../../shared/output'
import { browserEndpoint, routeKey } from '../../../shared/deviceEffects'
import type { State, Bridge } from '../../../shared/model'

type DefaultOutput = { id?: string; group: string; label: string }

// Compare like identifiers. An alias can temporarily lose its group or be
// regrouped with a microphone without changing the underlying render device.
function differentOutput(a: DefaultOutput, b: DefaultOutput) {
  if (a.id && b.id) return a.id !== b.id
  if (a.group && b.group) return a.group !== b.group
  return !!(a.label && b.label && a.label !== b.label)
}

// Chromium sink IDs and Windows endpoint IDs are in different namespaces.
// Recheck after a burst of Bluetooth profile changes, then back off while
// disconnected. Polling stops once the preferred endpoint is active again.
export function deviceRoute(api: Bridge) {
  let failures = 0
  let sink: string | undefined = ''
  let retryTimer = 0
  let state: State | undefined,
    key = '',
    generation = 0,
    timer = 0,
    lastDefault: DefaultOutput | undefined,
    retryPending = false
  function schedule(ms: number, candidate?: DefaultOutput) {
    clearTimeout(timer)
    const token = ++generation
    timer = window.setTimeout(() => void inspect(token, candidate), ms)
  }
  function changed() {
    failures = 0
    retryPending = !!state?.outputFallback
    schedule(420)
  }
  async function inspect(token: number, candidate?: DefaultOutput) {
    if (!state) return
    const route = routeKey(state)
    const { output, device, nativeDevice } = state.prefs
    const browser = output === 'browser',
      preferred = browser ? device : nativeDevice
    const [devices, endpoints] = await Promise.all([
      navigator.mediaDevices.enumerateDevices().catch(() => []),
      !browser && preferred ? api.endpoints().catch(() => []) : []
    ])
    if (token !== generation || route !== routeKey(state) || state.mePlayback) return
    const outputs = devices.filter((d) => d.kind === 'audiooutput')
    const ids = browser ? outputs.map((d) => d.deviceId) : endpoints.map((d) => d.id)
    // An empty native list also means the Windows query may have failed.
    if (preferred && ids.length) {
      const missing = !ids.includes(preferred)
      if (!missing && browser && failures >= 3) return
      if (missing !== !!state.deviceMissing) {
        api.outputEvent(missing ? 'missing' : 'restored', key)
        return
      }
    }
    const current = !browser && outputs.find((d) => d.deviceId === 'default')
    const physical = current ? browserEndpoint(outputs, '') : null
    if (current && (current.groupId || current.label)) {
      const next = { id: physical?.id, group: current.groupId, label: current.label }
      if (lastDefault && (!preferred || state.deviceMissing) && differentOutput(lastDefault, next)) {
        // Device enumeration can briefly expose another default during a
        // hotplug. Re-read it before releasing a working WASAPI stream.
        if (!candidate || differentOutput(candidate, next)) {
          schedule(160, next)
          return
        }
        lastDefault = next
        api.outputEvent('default', key)
        schedule(120)
        return
      }
      // An incomplete snapshot must not erase a previously resolved ID.
      if (!lastDefault || next.id || (!lastDefault.id && (next.group || !lastDefault.group)))
        lastDefault = next
    }
    const fallback = state.outputFallback || state.deviceMissing
    const explicit = !browser && !fallback && preferred
    const row = explicit && endpoints.find((d) => d.id === explicit)
    const selected = browser && !fallback ? device : ''
    const ready = browser || state.outputFallback ? sink === selected : !state.playing || !!state.outputInfo
    if (ready && (!explicit || row)) {
      const actual = row
        ? { id: 'native:' + row.id, label: row.label.slice(0, 160) }
        : browser ? browserEndpoint(outputs, selected) : physical
      const known = state.deviceEffects
      if (
        known?.route !== route ||
        known.current?.id !== actual?.id ||
        known.current?.label !== actual?.label
      ) {
        void api.deviceEffects({ action: 'report', route, device: actual }).catch(() => {})
      }
    }
    if (
      state.outputFallback &&
      !retryTimer &&
      retryPending &&
      (!preferred || ids.includes(preferred) || state.deviceMissing)
    ) {
      retryPending = false
      retryTimer = window.setTimeout(() => {
        retryTimer = 0
        if (state?.outputFallback && !state.mePlayback && routeKey(state) === route)
          api.outputEvent('retry', key)
      }, 1200)
      return
    }
    if (state.deviceMissing || (preferred && !ids.length)) schedule(8000)
  }
  navigator.mediaDevices.addEventListener('devicechange', changed)
  return {
    update(s: State) {
      const old = state
      state = s
      // The missing/restored event already rerouted the sink. Establish a
      // fresh default on fallback, even if the unplug also changed it.
      if (s.deviceMissing !== old?.deviceMissing) lastDefault = undefined
      if (!s.outputFallback || key !== outputPreference(s.prefs)) {
        clearTimeout(retryTimer)
        retryTimer = 0
        retryPending = false
      }
      if (key !== outputPreference(s.prefs)) {
        key = outputPreference(s.prefs)
        failures = 0
        lastDefault = undefined
        schedule(0)
      } else if (
        s.outputFallback && old?.outputFallback && s.playing && !s.mePlayback &&
        (!old.playing || (s.session !== old.session && s.transitionFrom !== old.session))
      ) {
        // A deck promotion advances the session while both songs are still
        // audible. Keep the working route until a restart or a device event.
        clearTimeout(retryTimer)
        retryTimer = 0
        retryPending = false
        api.outputEvent('retry', key)
      } else if (
        s.outputFallback !== old?.outputFallback ||
        s.deviceMissing !== old?.deviceMissing ||
        (old?.mePlayback && !s.mePlayback) ||
        (s.outputInfo && !old?.outputInfo)
      ) {
        // Retry a lost live stream once. Repeatedly reopening an endpoint
        // that never started would interrupt the working system mixer.
        if (s.outputFallback && old?.outputInfo) retryPending = true
        schedule(0)
      }
    },
    changing() {
      sink = undefined
    },
    connected(target: string) {
      sink = target
      failures = 0
      schedule(0)
    },
    failed(native: boolean) {
      if (!native) failures++
      api.outputEvent(native ? 'failed' : 'missing', key)
    },
    dispose() {
      generation++
      clearTimeout(retryTimer)
      clearTimeout(timer)
      navigator.mediaDevices.removeEventListener('devicechange', changed)
    }
  }
}

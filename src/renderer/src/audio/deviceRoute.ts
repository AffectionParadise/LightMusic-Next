import { outputPreference } from '../../../shared/output'
import { browserEndpoint, routeKey } from '../../../shared/deviceEffects'
import type { State, Bridge } from '../../../shared/model'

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
    defaultId = '',
    retryPending = false
  function schedule(ms: number) {
    clearTimeout(timer)
    const token = ++generation
    timer = window.setTimeout(() => void inspect(token), ms)
  }
  function changed() {
    failures = 0
    retryPending = !!state?.outputFallback
    schedule(420)
  }
  async function inspect(token: number) {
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
    const current = outputs.find((d) => d.deviceId === 'default')
    const id = current?.groupId || current?.label || ''
    const switched = defaultId && id && defaultId !== id
    if (id) defaultId = id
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
    if (!browser && switched && (!preferred || state.deviceMissing)) {
      api.outputEvent('default', key)
      schedule(120)
      return
    }
    const fallback = state.outputFallback || state.deviceMissing
    const explicit = !browser && !fallback && preferred
    const row = explicit && endpoints.find((d) => d.id === explicit)
    const selected = browser && !fallback ? device : ''
    const ready = browser || state.outputFallback ? sink === selected : !state.playing || !!state.outputInfo
    if (ready && (!explicit || row)) {
      const actual = row
        ? { id: 'native:' + row.id, label: row.label.slice(0, 160) }
        : browserEndpoint(outputs, selected)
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
      if (!s.outputFallback || key !== outputPreference(s.prefs)) {
        clearTimeout(retryTimer)
        retryTimer = 0
        retryPending = false
      }
      if (key !== outputPreference(s.prefs)) {
        key = outputPreference(s.prefs)
        failures = 0
        defaultId = ''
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

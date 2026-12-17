import { outputPreference } from '../../../shared/output'
import type { State, Bridge } from '../../../shared/model'

// Chromium sink IDs and Windows endpoint IDs are in different namespaces.
// Recheck after a burst of Bluetooth profile changes, then back off while
// disconnected. Polling stops once the preferred endpoint is active again.
export function deviceRoute(api: Bridge) {
  let failures = 0
  let state: State | undefined,
    key = '',
    generation = 0,
    timer = 0,
    defaultId = '',
    attempts = 0
  function schedule(ms: number) {
    clearTimeout(timer)
    const token = ++generation
    timer = window.setTimeout(() => void inspect(token), ms)
  }
  function changed() {
    failures = 0
    attempts = 0
    schedule(420)
  }
  async function inspect(token: number) {
    if (!state) return
    const { output, device, nativeDevice } = state.prefs
    const browser = output === 'browser',
      preferred = browser ? device : nativeDevice
    const [devices, endpoints] = await Promise.all([
      navigator.mediaDevices.enumerateDevices().catch(() => []),
      !browser && preferred ? api.endpoints().catch(() => []) : []
    ])
    if (token !== generation) return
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
      return
    }
    if (
      state.outputFallback &&
      attempts < 3 &&
      (!preferred || ids.includes(preferred) || state.deviceMissing)
    ) {
      attempts++
      api.outputEvent('retry', key)
      return
    }
    if (state.deviceMissing || (preferred && !ids.length)) schedule(8000)
  }
  navigator.mediaDevices.addEventListener('devicechange', changed)
  return {
    update(s: State) {
      const old = state
      state = s
      if (key !== outputPreference(s.prefs)) {
        key = outputPreference(s.prefs)
        attempts = 0
        failures = 0
        defaultId = ''
        schedule(0)
      } else if (s.outputFallback && !old?.outputFallback) {
        if (attempts < 3) schedule(1200 * 2 ** attempts)
      } else if (s.deviceMissing !== old?.deviceMissing) {
        if (s.deviceMissing) schedule(1400)
        else attempts = 0
      } else if (s.outputInfo && !old?.outputInfo) attempts = 0
    },
    connected() {
      failures = 0
    },
    failed(native: boolean) {
      if (!native) failures++
      api.outputEvent(native ? 'failed' : 'missing', key)
    },
    dispose() {
      generation++
      clearTimeout(timer)
      navigator.mediaDevices.removeEventListener('devicechange', changed)
    }
  }
}

import { outputPreference } from '../../../shared/output'
import { browserEndpoint, routeKey } from '../../../shared/deviceEffects'
import type { State, Bridge } from '../../../shared/model'

type DefaultOutput = { id?: string; group: string; label: string }

// 只比较同类标识。别名暂时丢失分组或与麦克风重新分组时，输出设备可能未变。
function differentOutput(a: DefaultOutput, b: DefaultOutput) {
  if (a.id && b.id) return a.id !== b.id
  if (a.group && b.group) return a.group !== b.group
  return !!(a.label && b.label && a.label !== b.label)
}

// 浏览器与 Windows 使用不同设备编号。蓝牙配置连续变化后复查，断开期间降低频率，
// 首选设备重新启用后停止轮询。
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
    // 原生列表为空也可能是 Windows 查询失败。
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
        // 热插拔期间默认设备可能短暂变化，释放正常的 WASAPI 流前再次确认。
        if (!candidate || differentOutput(candidate, next)) {
          schedule(160, next)
          return
        }
        lastDefault = next
        api.outputEvent('default', key)
        schedule(120)
        return
      }
      // 不完整快照不能清除已解析的编号。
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
      // 断开或恢复事件已重定向输出，回退时重新记录默认设备，兼容拔出时默认设备同步变化。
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
        // 新台接管时会话已更新但两曲仍同时发声，保留有效路由直至重启或设备变化。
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
        // 运行中断流仅重试一次。反复打开从未启动的设备会打断正常的系统混音。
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

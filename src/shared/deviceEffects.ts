import type { State } from './model'
import { outputPreference, type Endpoint } from './output'

export type DeviceEffectsView = {
  enabled: boolean
  current?: Endpoint
  active?: string
  route: string
  bindings: Endpoint[]
}
export type DeviceEffectsRequest =
  | { action: 'report'; route: string; device: Endpoint | null }
  | { action: 'bind' | 'recall' | 'remove'; id: string }
  | { action: 'toggle'; enabled: boolean }
export const maxBindings = 32
export const routeKey = (s: Pick<State, 'prefs' | 'deviceMissing' | 'outputFallback'>) =>
  outputPreference(s.prefs) + (s.outputFallback ? '/fallback' : s.deviceMissing ? '/missing' : '/normal')

// 将默认别名解析到具体 Chromium 输出端。分组 ID 可能在重载后改变，仅用于本次枚举内关联。
export function browserEndpoint(
  devices: Pick<MediaDeviceInfo, 'deviceId' | 'groupId' | 'label'>[],
  selected: string
): Endpoint | null {
  let row = devices.find((d) => d.deviceId === (selected || 'default'))
  if (!row) return null
  if (row.deviceId === 'default' || row.deviceId === 'communications') {
    const group = row.groupId
    const matches = devices.filter(
      (d) =>
        group &&
        group === d.groupId &&
        d.deviceId &&
        d.deviceId !== 'default' &&
        d.deviceId !== 'communications'
    )
    if (matches.length !== 1) return null
    row = matches[0]
  }
  return {
    id: 'browser:' + row.deviceId,
    label: (row.label || 'Audio ' + row.deviceId.slice(-6)).slice(0, 160)
  }
}

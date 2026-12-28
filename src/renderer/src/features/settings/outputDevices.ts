import type { Endpoint } from '../../../../shared/output'

export function browserEndpoints(
  devices: readonly Pick<MediaDeviceInfo, 'kind' | 'deviceId' | 'label'>[]
): Endpoint[] {
  return devices
    .filter((d) => d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default')
    .map((d, i) => ({ id: d.deviceId, label: d.label || 'Device ' + (i + 1) }))
}

export function outputChoices(
  devices: readonly Endpoint[],
  selected: string,
  defaultLabel: string,
  unavailable: string
) {
  const options = [['', defaultLabel], ...devices.map(({ id, label }) => [id, label])]
  if (selected && !devices.some((d) => d.id === selected)) options.push([selected, unavailable])
  return options
}

// 设备插拔可能连续触发多次。只接收本轮最新的结果，退出页面或切换模式时使未完成的枚举失效。
export function watchOutputDevices(
  source: EventTarget,
  enumerate: () => Promise<Endpoint[]>,
  show: (list: Endpoint[]) => void
) {
  let generation = 0
  async function refresh() {
    const request = ++generation
    try {
      const devices = await enumerate()
      if (request === generation) show(devices)
    } catch {
      // 设备服务暂时不可用时保留上次的列表，下次插拔或重新进入输出页时再试。
    }
  }
  source.addEventListener('devicechange', refresh)
  void refresh()
  return () => {
    generation++
    source.removeEventListener('devicechange', refresh)
  }
}

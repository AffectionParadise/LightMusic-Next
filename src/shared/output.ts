// 设置、迁移、渲染端音频图与原生输出共同支持的取值。自动位深由界面单独翻译。
export const sampleRates: readonly number[] = Object.freeze([44100, 48000, 88200, 96000, 192000])
export const depths: readonly string[] = Object.freeze(['auto', 'S16LE', 'S24LE', 'S24_32LE', 'S32LE', 'F32LE'])

export function outputPreference(p: { output: string; device: string; nativeDevice: string }) {
  return p.output + ':' + (p.output === 'browser' ? p.device : p.nativeDevice)
}
export type Endpoint = { id: string; label: string }
export type OutputReopen = {
  at: number
  reason: 'default' | 'missing' | 'restored' | 'retry' | 'playback' | 'settings' | 'format' |
    'timeout' | 'failure' | 'backpressure'
}
export const endpointId = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\{0\.0\.0\.00000000\}\.\{[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\}$/i.test(value)
export function nativeOptions(device: string, quality: number, lowLatency: boolean, exclusive: boolean, win32 = false) {
  if (
    (device && !endpointId(device)) ||
    !Number.isInteger(quality) ||
    quality < 0 ||
    quality > 10 ||
    typeof lowLatency !== 'boolean' ||
    typeof exclusive !== 'boolean'
  )
    throw Error('Invalid output settings')
  return {
    resample: 'quality=' + quality,
    sink: [
      win32 ? 'wasapisink' : 'wasapi2sink',
      'exclusive=' + exclusive,
      ...(win32 ? [] : ['continue-on-error=false']),
      'low-latency=' + lowLatency,
      ...(device ? ['device=' + device] : []),
      ...(!exclusive && !lowLatency ? ['buffer-time=35000'] : [])
    ]
  }
}

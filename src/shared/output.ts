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
export function nativeOptions(device: string, quality: number, lowLatency: boolean, exclusive: boolean) {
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
      'wasapi2sink',
      'exclusive=' + exclusive,
      'continue-on-error=false',
      'low-latency=' + lowLatency,
      ...(device ? ['device=' + device] : []),
      ...(!exclusive && !lowLatency ? ['buffer-time=35000'] : [])
    ]
  }
}

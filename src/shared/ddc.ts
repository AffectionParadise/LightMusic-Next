// 设备校准独立于音乐预设和 ViPER 音色处理。
export const ddcDefaults = { ddcId: '', ddcEnabled: false, ddcHeadroom: true }
export const ddcSize = 945152
export const ddcRevision = '4a48d8a4ce24aefd2444c3f1e65a2ad498012968'
export const ddcPath = 'android_4.x-5.x/assets/ViPERDDC.db'
export const vdcLimit = 32768
export const validDdcId = (id: unknown): id is string =>
  typeof id === 'string' && /^(?:stock:[0-9]{1,10}|vdc:[a-f0-9]{64})$/.test(id)

export type DdcSelection = typeof ddcDefaults & { effectsOn: boolean }
export type DdcEntry = { id: string; brand: string; model: string; at44: number[]; at48: number[] }
export type DdcRequest =
  | 'load'
  | 'download'
  | 'cancel'
  | 'remove'
  | { action: 'import'; bytes: Uint8Array }
  | { action: 'vdc'; name: string; text: string }
  | { action: 'forget'; id: string }
export type DdcIssue = 'invalid' | 'network' | 'canceled' | 'disk' | 'busy' | 'limit'
export type DdcReply = { entries: DdcEntry[]; added?: string; damaged?: boolean } | { error: DdcIssue }

// ViPER 存储正向相加的反馈系数，先转换为 StereoTone 的分母约定，再用二阶实系数 Jury 判据核验两个极点。
export function ddcSections(raw: string) {
  if (typeof raw !== 'string' || raw.length > vdcLimit) throw Error('Invalid DDC')
  const parts = raw.split(',')
  if (!parts.length || parts.length > 16 * 5 || parts.length % 5) throw Error('Invalid section count')
  const c = parts.map((v) => {
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim())) throw Error('Invalid coefficient')
    return Number(v)
  })
  for (let i = 0; i < c.length; i += 5) {
    const u = c[i + 3],
      v = c[i + 4]
    if (1 - v - Math.abs(u) < 1e-9 || 1 + v < 1e-9) throw Error('Unstable filter')
    c[i + 3] = -u
    c[i + 4] = -v
  }
  if (c.some((x) => !Number.isFinite(x) || Math.abs(x) > 16)) throw Error('Out of range')
  return c
}

export function parseVdc(text: string) {
  if (text.length > vdcLimit) throw Error('Invalid VDC')
  let at44: number[] | undefined, at48: number[] | undefined
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#') || line.startsWith('//')) continue
    if (line.startsWith('SR_44100:') && !at44) at44 = ddcSections(line.slice(9))
    else if (line.startsWith('SR_48000:') && !at48) at48 = ddcSections(line.slice(9))
    else throw Error('Invalid VDC field')
  }
  if (!at44 || !at48 || at44.length !== at48.length) throw Error('Incomplete VDC')
  for (const [rate, c] of [
    [44100, at44],
    [48000, at48]
  ] as const) {
    const { peak, low } = ddcResponse(c, rate)
    if (!Number.isFinite(peak + low) || peak > 30 || low < -60) throw Error('Extreme response')
  }
  return { at44, at48 }
}

// 内置各段为峰值滤波器，逐段还原中心频率、增益和 Q 值，避免复用 48 kHz 系数造成中心偏移。
function retune(c: number[], source: number, rate: number) {
  const result: number[] = []
  for (let i = 0; i < c.length; i += 5) {
    const [b0, b1, b2, a1, a2] = c.slice(i, i + 5)
    const w = Math.acos(-a1 / (1 + a2))
    if (
      Math.abs(b1 - a1) > 1e-6 ||
      Math.abs(b0 + b2 - 1 - a2) > 1e-6 ||
      !(w > 0 && w < Math.PI) ||
      b0 <= b2
    )
      return null
    const dest = (w * source) / rate
    const ratio = Math.sin(dest) / Math.sin(w) / (1 + a2)
    const p = (1 - a2) * ratio,
      q = (b0 - b2) * ratio
    const d = 1 + p,
      mid = (-2 * Math.cos(dest)) / d
    result.push((1 + q) / d, mid, (1 - q) / d, mid, (1 - p) / d)
  }
  return result
}

export function ddcDb(c: number[], hz: number, rate: number) {
  const angle = (2 * Math.PI * hz) / rate,
    cos = Math.cos(angle),
    sin = Math.sin(angle)
  // 提取一个单位延迟，避免直流附近数值相消。
  const power = (a: number, b: number, d: number) => ((a + d) * cos + b) ** 2 + ((a - d) * sin) ** 2
  let db = 0
  for (let i = 0; i < c.length; i += 5) {
    db += 10 * Math.log10(power(c[i], c[i + 1], c[i + 2]) / power(1, c[i + 3], c[i + 4]))
  }
  return db
}

export function ddcResponse(c: number[], rate: number) {
  let peak = -Infinity,
    low = Infinity
  function sample(hz: number) {
    const db = ddcDb(c, hz, rate)
    peak = Math.max(peak, db)
    low = Math.min(low, db)
  }
  sample(0)
  for (let i = 0; i <= 768; i++) sample(10 * (rate / 20) ** (i / 768))
  // 即使提升带宽很窄，也须覆盖中心频率与极点角度。
  for (let i = 0; i < c.length; i += 5) {
    const a = c[i + 3],
      b = c[i + 4]
    for (const d of [1 + b, 2 * Math.sqrt(b)])
      if (d > Math.abs(a)) sample((Math.acos(-a / d) * rate) / (2 * Math.PI))
  }
  return { peak, low }
}

export function ddcPlan(entry: DdcEntry, rate: number, compensate: boolean) {
  const source = rate === 44100 || rate === 88200 ? 44100 : 48000
  const raw = source === 44100 ? entry.at44 : entry.at48
  const coefficients =
    rate === source ? raw : [88200, 96000, 192000].includes(rate) ? retune(raw, source, rate) : null
  if (!coefficients) return null
  const { peak, low } = ddcResponse(coefficients, rate)
  if (!Number.isFinite(peak + low) || peak > 30 || low < -60) return null
  const trim = compensate ? -Math.ceil(Math.max(0, peak - 1e-6) * 10) / 10 : 0
  return {
    key: entry.id + '@' + rate + '/' + trim,
    coefficients,
    gain: 10 ** (trim / 20),
    peak,
    low,
    trim,
    source,
    rate
  }
}

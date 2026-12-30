// 兼容旧 Electron 配置的数值。三个增强档位用名称标识，禁止虚构码率，顺序取自 Java AudioQuality ID。
export const audioLevels = [128000, 192000, 320000, 999000, 'hires', 'atmosphere', 'master'] as const
export type AudioLevel = (typeof audioLevels)[number]
// level 表示重放请求，tier 表示实际交付的版本。
export type VerifiedQuality = { level: AudioLevel; tier: AudioLevel; label: string }
export type SourceProbe = {
  label: string
  level: AudioLevel
  verified: VerifiedQuality[]
  via?: string
  duration?: number
}

export function qualityName(tier: AudioLevel, en: boolean) {
  if (typeof tier === 'number' && tier < 999000) return tier / 1000 + ' kbps'
  return tier === 'hires' ? 'Hi-Res' : audioNames[audioLevels.indexOf(tier)][en ? 1 : 0]
}
export function deliveredLevel(label?: string) {
  const tier = streamTier(label)
  return tier ? audioLevels[qualityMarks.indexOf(tier)] : undefined
}

// 高档查询单条线路的上限短于比较窗口，给读取文件头和取消慢请求保留时间。
export const qualityTiming = { request: 4000, comparison: 4800, lookup: 5200 } as const

// 已交付低档时给较慢的高档一次完整比较机会。达到 HQ 或用户上限后仍用原来的短等待。
export function belowHqTarget(label: string | undefined, preferred: AudioLevel) {
  const tier = deliveredLevel(label)
  return typeof tier === 'number' && tier < 320000 && (typeof preferred === 'string' || tier < preferred)
}
export function qualityWaitMs(label: string | undefined, preferred: AudioLevel, normalMs: number) {
  return belowHqTarget(label, preferred) ? Math.max(normalMs, qualityTiming.comparison) : normalMs
}
export type MediaQuality = number | AudioLevel
export const audioNames = [
  ['普通', 'Standard'],
  ['高', 'High'],
  ['超高', 'Super'],
  ['无损', 'Lossless'],
  ['高解析音频', 'High resolution'],
  ['至臻全景声', 'Atmosphere'],
  ['至臻母带', 'Master']
]
// 只请求播放适配器明确提供且互不重复的版本。
export function sourceLevels(source?: string): readonly AudioLevel[] {
  switch (source) {
    case 'NC':
    case 'QQ':
    case 'KG':
      return ['master', 'atmosphere', 'hires', 999000, 320000, 128000]
    case 'KW':
    case 'MG':
      return ['hires', 999000, 320000, 128000]
    case 'QS':
      return ['hires', 999000, 320000, 192000, 128000]
    case 'BI':
    case 'FA':
    case 'XM':
    case 'LZ':
      return [128000]
    default:
      return [999000, 320000, 128000]
  }
}
// 增强档先找同名版本，缺档时不限于低于偏好的版本。数字档保留原有的流量上限。
export function audioRequests(source: string | undefined, preferred: MediaQuality): AudioLevel[] {
  const levels = sourceLevels(source)
  if (typeof preferred === 'string') {
    return levels.includes(preferred) ? [preferred, ...levels.filter((l) => l !== preferred)] : [...levels]
  }
  const limit =
    preferred >= 192000 && preferred < 320000 && !levels.includes(192000)
      ? 320000
      : Math.max(128000, preferred)
  return levels.filter((l) => typeof l === 'number' && l <= limit)
}

// 比较实际交付的版本。增强档精确匹配优先，其余按音质由高到低。数字档仍优先最接近的达标版本。
export function audioPriority(actual: AudioLevel | undefined, preferred: AudioLevel) {
  if (actual === undefined) return -1
  const rank = audioLevels.indexOf(actual)
  const target = audioLevels.indexOf(preferred)
  if (actual === preferred) return audioLevels.length * 2
  if (typeof preferred === 'string' || rank < target) return rank
  return audioLevels.length * 2 - (rank - target)
}

// 同档可能包含几个不同码率，如汽水的 64 和 128 kbps。容器不同或无损压缩率不同不能据此判优。
function lossyRate(label?: string) {
  const match = label?.match(/^(MP3|AAC|M4A|OGG|OPUS|WMA)\s*·\s*≈?(\d+)\s*kbps$/i)
  const rate = Number(match?.[2])
  if (match && rate > 0 && rate <= 512) return { format: match[1].toUpperCase(), rate }
}

export function compareLossyRates(next?: string, current?: string) {
  const a = lossyRate(next)
  const b = lossyRate(current)
  return a && b && a.format === b.format ? a.rate - b.rate : 0
}

export function compareAudio(next: string | undefined, current: string | undefined, preferred: AudioLevel) {
  const tier = deliveredLevel(next)
  const rank = audioPriority(tier, preferred) - audioPriority(deliveredLevel(current), preferred)
  const fallback = tier !== undefined && audioLevels.indexOf(tier) < audioLevels.indexOf(preferred)
  return rank || (fallback ? compareLossyRates(next, current) : 0)
}

// 降到 64 kbps 时仍有必要请求 128 档。数字偏好达标即停，估算码率的轻微偏差不额外取流。
export function canImproveAudio(request: AudioLevel, current: string | undefined, preferred: AudioLevel) {
  const tier = deliveredLevel(current)
  if (tier === undefined) return true
  if (request !== tier) return audioLevels.indexOf(request) > audioLevels.indexOf(tier)
  if (request === preferred || typeof request !== 'number' || request >= 999000) return false
  const measured = lossyRate(current)
  return !!measured && measured.rate * 1000 < request * (typeof preferred === 'string' ? 1 : 0.9)
}

export function preferredAudio(prefs: { playQuality: AudioLevel; preferLossless: boolean }): AudioLevel {
  return prefs.preferLossless && audioLevels.indexOf(prefs.playQuality) < 3 ? 999000 : prefs.playQuality
}

// 明确选择的音质优先于可选无损下限。加载旧配置或修改下载音质时保持此选择。
export function choosePlaybackQuality(playQuality: AudioLevel, preferLossless: boolean) {
  return preferredAudio({ playQuality, preferLossless }) === playQuality
    ? { playQuality }
    : { playQuality, preferLossless: false }
}
// 偏好顺序遵循 audioLevels。Java 目录 ID 单独采用固定五档，0 为高解析度，已存歌单也适用。
const catalogueMarks = ['hr', 'sq', 'hq', 'mq', 'lq'] as const
export const qualityMarks = ['lq', 'mq', 'hq', 'sq', 'hr', 'atmosphere', 'master'] as const
export function qualityType(n: unknown): number | undefined {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < catalogueMarks.length ? n : undefined
}
type AudioInfo = Pick<
  import('./model').Track,
  | 'format'
  | 'source'
  | 'bitDepth'
  | 'sampleRate'
  | 'bitrate'
  | 'video'
  | 'qualityType'
  | 'lastQuality'
  | 'lossless'
  | 'bytes'
  | 'duration'
>
type Input = Partial<AudioInfo>
type Tier = (typeof qualityMarks)[number]
export function isHiRes(bitDepth: number, sampleRate: number) {
  return bitDepth >= 24 && sampleRate > 48000
}
function byRate(kbps: number): Tier | undefined {
  if (kbps > 0 && kbps <= 512) return kbps >= 300 ? 'hq' : kbps >= 180 ? 'mq' : 'lq'
}
export function streamTier(label?: string): Tier | undefined {
  if (!label) return
  const mark = qualityMarks.find((item) => item === label.toLowerCase())
  if (mark) return mark
  if (/\b(?:master|jymaster)\b|(?:至臻|超清)母带/i.test(label)) return 'master'
  if (/\b(?:atmosphere|sky)\b|全景声/i.test(label)) return 'atmosphere'
  if (/\b(?:hr|hi[-_ ]?res|dsf|dff)\b/i.test(label)) return 'hr'
  if (/^(flac|alac|ape|wav|aiff?|wv|tak|tta)\b/i.test(label)) return 'sq'
  return byRate(Number(label.match(/(\d+)\s*kbps/i)?.[1]))
}
export function qualityInfo(track: Input, delivered?: string) {
  if (track.video) return
  if (track.source) {
    const current = streamTier(delivered)
    if (current) return { tier: current, origin: 'playing' as const }
    if (delivered) return // 未测量的直播流禁止沿用目录或历史徽标。
    const advertised = qualityType(track.qualityType)
    if (advertised !== undefined) return { tier: catalogueMarks[advertised], origin: 'catalogue' as const }
    const last = streamTier(track.lastQuality)
    if (last) return { tier: last, origin: 'previous' as const }
  }
  const format = track.format?.replace(/^\./, '') || ''
  if (!track.source && (track.lossless ?? /^(flac|alac|ape|wav|aiff?|wv|tak|tta|dsf|dff)$/i.test(format))) {
    const hi = isHiRes(track.bitDepth || 0, track.sampleRate || 0) || /^(dsf|dff)$/i.test(format)
    return { tier: hi ? ('hr' as const) : ('sq' as const), origin: 'file' as const }
  }
  const rate =
    track.bitrate ||
    (!track.source && track.bytes && track.duration && track.duration > 0
      ? (track.bytes * 8) / track.duration
      : 0)
  const tier = byRate(rate / 1000)
  if (tier)
    return {
      tier,
      origin: track.source
        ? ('catalogue' as const)
        : track.bitrate
          ? ('file' as const)
          : ('estimated' as const)
    }
}
export function qualityMark(track: Input, delivered?: string) {
  return qualityInfo(track, delivered)?.tier
}

export function netEaseLevel(value: MediaQuality) {
  switch (value) {
    case 'master':
      return 'jymaster'
    case 'atmosphere':
      return 'sky'
    case 'hires':
      return 'hires'
    case 999000:
      return 'lossless'
    case 320000:
    case 192000:
      return 'exhigh'
    default:
      return 'standard'
  }
}

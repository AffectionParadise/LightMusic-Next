// Numeric values from earlier Electron profiles remain valid. The three enhanced
// tiers are names, not fabricated bitrates. Order is the Java AudioQuality ID.
export const audioLevels = [128000, 192000, 320000, 999000, 'hires', 'atmosphere', 'master'] as const
export type AudioLevel = (typeof audioLevels)[number]
// "level" is the request to replay. "tier" is the rendition it actually delivered.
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
// Request only distinct renditions exposed by the playback adapters.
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
export function preferredAudio(prefs: { playQuality: AudioLevel; preferLossless: boolean }): AudioLevel {
  return prefs.preferLossless && audioLevels.indexOf(prefs.playQuality) < 3 ? 999000 : prefs.playQuality
}

// An explicit quality choice takes precedence over the optional lossless floor.
// Loading old preferences or editing the download quality must not change it.
export function choosePlaybackQuality(playQuality: AudioLevel, preferLossless: boolean) {
  return preferredAudio({ playQuality, preferLossless }) === playQuality
    ? { playQuality }
    : { playQuality, preferLossless: false }
}
// Preference order follows audioLevels. Java catalogue IDs are a separate,
// fixed five-tier scale (0 is Hi-Res), including in saved playlists.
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
  if (/\b(?:master|jymaster)\b|至臻母带/i.test(label)) return 'master'
  if (/\b(?:atmosphere|sky)\b|至臻全景声/i.test(label)) return 'atmosphere'
  if (/\b(?:hr|hi[-_ ]?res|dsf|dff)\b/i.test(label)) return 'hr'
  if (/^(flac|alac|ape|wav|aiff?|wv|tak|tta)\b/i.test(label)) return 'sq'
  return byRate(Number(label.match(/(\d+)\s*kbps/i)?.[1]))
}
export function qualityInfo(track: Input, delivered?: string) {
  if (track.video) return
  if (track.source) {
    const current = streamTier(delivered)
    if (current) return { tier: current, origin: 'playing' as const }
    if (delivered) return // An unmeasured live stream must not inherit a catalogue or historical badge.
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

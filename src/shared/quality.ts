// Numeric values from earlier Electron profiles remain valid. The three enhanced
// tiers are names, not fabricated bitrates. Order is the Java AudioQuality ID.
export const audioLevels = [128000, 192000, 320000, 999000, 'hires', 'atmosphere', 'master'] as const
export type AudioLevel = (typeof audioLevels)[number]
export type MediaQuality = number | AudioLevel
export const audioNames = [
  ['普通', 'Standard'],
  ['高', 'High'],
  ['超高', 'Super'],
  ['无损', 'Lossless'],
  ['Hi-Res', 'Hi-Res'],
  ['至臻全景声', 'Atmosphere'],
  ['至臻母带', 'Master']
]
export function preferredAudio(prefs: { playQuality: AudioLevel; preferLossless: boolean }): AudioLevel {
  return prefs.preferLossless && audioLevels.indexOf(prefs.playQuality) < 3 ? 999000 : prefs.playQuality
}
export const qualityMarks = ['lq', 'mq', 'hq', 'sq', 'hr'] as const
export function qualityMark(
  track: {
    format: string
    source?: string
    bitDepth?: number
    sampleRate?: number
    bitrate?: number
    video?: boolean
  },
  delivered?: string
) {
  if (track.video) return
  const format = track.source ? delivered?.split(' · ')[0] : track.format
  if (format && /^(flac|alac|ape|wav|aiff?|wv|tak|tta|dsf|dff)$/i.test(format)) {
    return ((track.bitDepth || 0) >= 24 && (track.sampleRate || 0) > 48000) || /^(dsf|dff)$/i.test(format)
      ? 'hr'
      : 'sq'
  }
  const kbps = track.source ? Number(delivered?.match(/(\d+)\s*kbps/i)?.[1]) : (track.bitrate || 0) / 1000
  if (kbps > 0 && kbps <= 512) return kbps >= 300 ? 'hq' : kbps >= 180 ? 'mq' : 'lq'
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

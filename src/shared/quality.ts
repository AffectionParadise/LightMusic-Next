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

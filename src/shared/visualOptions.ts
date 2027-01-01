import { movieRates, type MovieCodec } from './lyricMovie'

// 只保存下次打开导出面板时采用的画面参数。选段、音轨和文件授权归正在编辑的任务。
export const movieDefaults = {
  movieDefaultCodec: 'qtrle' as MovieCodec,
  movieDefaultPortrait: false,
  movieDefaultSize: 720 as 720 | 1080,
  movieDefaultFps: 24,
  movieDefaultPlacement: 'lower' as 'lower' | 'center' | 'upper'
}

export const visualOptions = {
  noticeDuration: 'standard' as 'standard' | 'extended',
  lyricCopyMode: 'legacy' as 'legacy' | 'original' | 'visible',
  lyricMouseSeek: 'double' as 'double' | 'single' | 'button',
  lyricPreviewStart: 'auto' as 'auto' | 'follow' | 'manual',
  islandWheelVolume: true,
  islandFocusHideMs: 2400 as 2400 | 0 | 5000,
  deskCountdownSeconds: 3 as 3 | 2 | 5,
  deskToolbarResponse: 'standard' as 'standard' | 'deliberate' | 'easy',
  tooltipDelay: 420 as 420 | 200 | 800,
  annualAutoAdvance: true,
  ...movieDefaults
}

export type VisualOptions = typeof visualOptions
const choices: { [K in keyof VisualOptions]: readonly VisualOptions[K][] } = {
  noticeDuration: ['standard', 'extended'],
  lyricCopyMode: ['legacy', 'original', 'visible'],
  lyricMouseSeek: ['double', 'single', 'button'],
  lyricPreviewStart: ['auto', 'follow', 'manual'],
  islandWheelVolume: [true, false],
  islandFocusHideMs: [2400, 0, 5000],
  deskCountdownSeconds: [3, 2, 5],
  deskToolbarResponse: ['standard', 'deliberate', 'easy'],
  tooltipDelay: [420, 200, 800],
  annualAutoAdvance: [true, false],
  movieDefaultCodec: ['qtrle', 'prores', 'vp9'],
  movieDefaultPortrait: [true, false],
  movieDefaultSize: [720, 1080],
  movieDefaultFps: movieRates,
  movieDefaultPlacement: ['lower', 'center', 'upper']
}

export function validVisualOption(key: string, value: unknown) {
  return !Object.hasOwn(choices, key) || choices[key as keyof VisualOptions].some(option => option === value)
}

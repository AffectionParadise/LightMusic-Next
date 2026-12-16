// Prefer word-synchronized and multi-voice files to optional line-only copies.
export const lyricFormats = [
  'ttml',
  'yrc',
  'qrc',
  'krc',
  'lrcx',
  'mrc',
  'lys',
  'elrc',
  'ksc',
  'trc',
  'dfxp',
  'xml',
  'json',
  'lrc',
  'srt',
  'vtt',
  'webvtt',
  'sbv',
  'smi',
  'sami',
  'ass',
  'ssa',
  'txt'
] as const
export type LyricFormat = (typeof lyricFormats)[number]
export const lyricExtensions: string[] = [...lyricFormats]
// Read-only compatibility for old sidecars and completed jobs. Never advertise or write this extension.
export const legacyLyric = 'lml'
export const isLyricFormat = (ext: string) => lyricExtensions.includes(ext) || ext === legacyLyric

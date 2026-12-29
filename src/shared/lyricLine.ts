// 播放状态、阅读器和导出共用的计时歌词。分词与时间轴计算由核心层完成。
type TimedText = { text: string; startTime: number; endTime: number }
export type Syllable = TimedText & { ruby?: TimedText[]; endsWithSpace?: boolean; obscene?: boolean; emptyBeat?: number }
export type Word = TimedText & { syllables?: Syllable[] }
export type AlternateText = { role: string; language?: string; text: string; syllables?: Syllable[] }
export type LyricDocumentMeta = {
  song?: { key?: string; title?: string; artist?: string; album?: string; durationMs?: number }
  source?: 'local' | 'imported' | 'online' | 'embedded' | 'navidrome'
  offsetMs?: number
  lyrics?: {
    title?: string
    artist?: string
    sourceChorusRanges?: { startTime: number; endTime: number }[]
    ttml?: { timingMode?: 'Word' | 'Line'; agents?: Record<string, { id: string; name?: string; type?: string }> }
  }
}
export type Furigana = { start: number; end: number; reading: string; words?: TimedText[] }
export type Line = {
  wordSegments?: string[]
  furigana?: Furigana[]
  time: number
  text: string
  words: Word[]
  endTime?: number
  sub?: string
  subWords?: Word[]
  kana?: string
  kanaWords?: Word[]
  roman?: string
  providedRoman?: string
  providedRomanWords?: Word[]
  romanWords?: Word[]
  alternateTexts?: AlternateText[]
  estimatedWordTiming?: boolean
  songPart?: string
  blockIndex?: number
  isChorus?: boolean
  chorusOrigin?: 'source' | 'text'
  // 仅源文件首行携带文件头，不作播放偏移。
  documentMeta?: LyricDocumentMeta
  id?: string
  agent?: string
  singer?: 'male' | 'female' | 'both'
  side?: 'start' | 'end'
  backing?: Line[]
  // 紧邻计时行的纯阅读文本不进入跳转索引。
  before?: string[]
  after?: string[]
  kind?: 'instrumental'
}

export type ReadingMode = 'auto' | 'japanese' | 'provided'
export type SongReadings = { mode: ReadingMode; corrections: string }

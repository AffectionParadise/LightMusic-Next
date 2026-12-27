import type { SleepOptions, SleepPlan, SleepResult } from '../core/sleepClock'
// A Folia comment may have no time, a real zero time, or a time but no text.
// Keep one addressable bookmark per comment, even when the label is abbreviated.
export type Moment = {
  kind: 'tag' | 'untimed' | 'comment' | 'pin'
  id: string
  text?: string
  order?: number
  createdAt?: number
  updatedAt?: number
  editedAt?: number
  addedAt?: number
}
export type Mark = { time: number; label: string; pregap?: number; moment?: Moment }
export const markText = (m: Mark) => m.moment?.text ?? m.label
export const markSelector = (m: Mark) => m.moment ? '\0' + m.moment.id : m.label
export type PlaybackNotes = {
  marks: Mark[]
  measurement?: { lufs: number; peak: number; wave: number[]; bpm?: number; musicalKey?: string }
  albumAnalysis?: { lufs: number; peak: number; count: number; target?: number; group: string }
  target?: number
  position?: number
  speed?: number
  offset?: number
  secondaryOffset?: number
  scale?: number
  fps?: number
  pjsFrames?: boolean
  holdSeconds?: number
  anchorEnd?: boolean
  plainAss?: boolean
  encoding?: string
  safeArea?: number
  announce?: boolean
  speechModel?: string
  voiceMode?: string
  audioLanguage?: string
  captionLanguage?: string
}
export type PlaybackTools = SleepPlan & {
  key: string
  notes: PlaybackNotes
  chapters: Mark[]
  a?: number
  b?: number
  stopAt?: number
  sleepResult?: SleepResult
  restoreLoop?: boolean
  live?: boolean
  captionLabels: string[]
  scriptFormats?: string[]
  primary: number
  secondary: number
  revision: number
  busy?: boolean
  issue?: string
  undoCount?: number
  offline?: {
    speech: boolean
    ocr: boolean
    stems: boolean
    models?: { name: string; mb: number; installed: boolean }[]
    mode?: string
  }
  processing?: string
  result?: string
}
export type SubtitleRow = {
  start: number
  end: number
  text: string
  speaker?: string
  runs?: { time: number; text: string }[]
  layout?: {
    vertical?: 'rl' | 'lr'
    line?: number
    position?: number
    size?: number
    align?: 'start' | 'center' | 'end' | 'left' | 'right'
  }
  tokens?: { word: string; p: number }[]
  image?: string
  assLine?: number
  assScript?: string
}
export const mediaActions = [
  'mark',
  'note',
  'unmark',
  'a',
  'b',
  'clearLoop',
  'repeatLine',
  'sleep',
  'chapterEnd',
  'speed',
  'offset',
  'secondaryOffset',
  'scale',
  'fps',
  'encoding',
  'primary',
  'secondary',
  'clearCaptions',
  'audioLanguage',
  'captionLanguage',
  'private',
  'remember',
  'contrast',
  'importChapters',
  'saveTranscript',
  'loudness',
  'albumTarget',
  'clearAlbumAnalysis',
  'preparePractice',
  'beginPractice',
  'clearMeasurement',
  'chapterLoop',
  'undoCaption',
  'safeArea',
  'announce',
  'speechModel',
  'voiceMode',
  'installModel',
  'removeModel',
  'speech',
  'ocr',
  'stems',
  'cancelProcessing',
  'holdSeconds',
  'anchorEnd',
  'plainAss',
  'pjsFrames'
] as const
export type CaptionCorrection = {
  type: 'captionCorrection'
  revision: number
  secondary: boolean
  index: number
  start: number
  end: number
  text: string
}
export type ToolCommand = {
  type: 'playbackTools'
  session: number
  action: (typeof mediaActions)[number]
  sleep?: SleepOptions & { id?: number; exitLoop?: boolean }
  value?: number
  label?: string
}
export function freshTools(
  key = '',
  notes: PlaybackNotes = { marks: [] },
  chapters: Mark[] = []
): PlaybackTools {
  return { key, notes, chapters, captionLabels: [], primary: -1, secondary: -1, revision: 0 }
}
export function resumePosition(position: number | undefined, duration: number) {
  return position != null && Number.isFinite(position) && position >= 3 && position < duration - 5
    ? position
    : 0
}
export function chapterBoundary(chapters: Mark[], now: number, duration: number) {
  return chapters.find((c) => c.time > now + 0.15)?.time || duration
}

// Sorted start times plus the prefix maximum end preserve simultaneous voices
// and long-running cues when seeking backwards or between adjacent lines.
export function indexCaptions(rows: SubtitleRow[]) {
  const maxima: number[] = []
  let max = 0
  for (const row of rows) maxima.push((max = Math.max(max, row.end)))
  return (time: number) => {
    let lo = 0,
      hi = rows.length
    while (lo < hi) {
      const m = (lo + hi) >>> 1
      if (rows[m].start <= time) lo = m + 1
      else hi = m
    }
    const active: SubtitleRow[] = []
    for (let i = lo - 1; i >= 0 && maxima[i] > time && active.length < 8; i--) {
      if (rows[i].end > time) active.push(rows[i])
    }
    return active.reverse()
  }
}

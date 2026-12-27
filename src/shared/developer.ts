export const developerDefaults = {
  consoleCapture: true,
  runtimeLogEnabled: false,
  runtimeLogMode: 'append',
  memoryMonitor: false,
  memoryLogEnabled: false,
  memoryLogMode: 'overwrite',
  memoryInterval: 2
}
export type RecordingPrefs = typeof developerDefaults
export const sampleIntervals = [1, 2, 5, 15]
export const logCapacity = 1000
export const sampleCapacity = 300
export function validRecording(key: string, value: unknown) {
  if (key === 'memoryInterval') return typeof value === 'number' && sampleIntervals.includes(value)
  if (key === 'runtimeLogMode' || key === 'memoryLogMode')
    return value === 'append' || value === 'overwrite'
  return true
}
export type Recording = 'runtime' | 'memory'
export type RecordAction = 'read' | 'clear' | 'folder'
export type Level = 'info' | 'warn' | 'error' | 'debug'
export type LogLine = { id: number; at: number; scope: string; level: Level; text: string }
export type ProcessReading = {
  pid: number
  role: string
  working: number
  privateMB: number | null
  cpu: number
  fds: number | null
}
export type Point = {
  id: number
  at: number
  working: number
  privateMB: number | null
  renderer: number | null
  heap: number | null
  cpu: number
  rendererFds: number | null
  gpuFds: number | null
}
export type SampleMetric = Exclude<keyof Point, 'id' | 'at'>
export type SampleSummary = Partial<Record<SampleMetric,{ count: number; high: number; low: number; mean: number }>>
export type RecordPage = {
  summary?: SampleSummary
  incidents?: number
  lines: LogLine[]
  points: Point[]
  processes: ProcessReading[]
  first: number
  path: string
  problem: '' | 'write' | 'full' | 'sample'
  skipped: number
}
export function formatLine(line: LogLine) {
  return (
    new Date(line.at).toISOString() +
    ' [' +
    line.level.toUpperCase() +
    '] [' +
    line.scope +
    '] ' +
    line.text
  )
}

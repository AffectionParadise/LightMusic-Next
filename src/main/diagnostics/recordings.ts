import { mkdir, readdir } from 'node:fs/promises'
import type { App, WebContents } from 'electron'
import {
  formatLine,
  logCapacity,
  sampleCapacity,
  type Level,
  type LogLine,
  type Point,
  type ProcessReading,
  type RecordPage,
  type Recording,
  type SampleMetric,
  type SampleSummary,
  type RecordingPrefs
} from '../../shared/developer'
import type { State } from '../../shared/model'
import { DebugFile } from './debugFiles'
import { incidentCount } from './localReports'

// Redact before deriving a module name, appending to memory, or writing a file.
// Treat a sensitive line as a whole: splitting an authorization header or a
// Windows path with spaces into words can leave the valuable part in the log.
export function safeMessage(input: string) {
  const text = input
    .slice(0, 4096)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
  if (
    /(?:authorization|bearer\s|cookie|token|passw(?:or)?d|secret|signature|api[-_ ]?key|session[_-]?id|private[_-]?key|credential|authkey|accesskey|[?&](?:key|sig|auth)=)/i.test(
      text
    )
  )
    return '[redacted] Sensitive fields omitted'
  return text
    .replace(
      /(?:[a-z][\w+.-]*:\/\/|(?:blob|data|file):|[a-z]:[\\/]|\\\\|(?:^|[\s("'=])\/\S).*/i,
      ' [location omitted]'
    )
    .replace(/[\w.+-]+@[\w.-]+\.\w+/g, '[email]')
    .replace(/[\w+/=-]{40,}/g, '[redacted]')
    .trim()
    .slice(0, 1200)
}

function rounded(n: number) {
  return Math.round(n * 10) / 10
}

export function memoryPoint(rows: ProcessReading[], heap: number | null, id: number, at: number): Point {
  const renderer = rows.find((row) => row.role === 'Renderer')
  return {
    id,
    at,
    working: rounded(rows.reduce((n, row) => n + row.working, 0)),
    privateMB: rows.every((row) => row.privateMB !== null)
      ? rounded(rows.reduce((n, row) => n + (row.privateMB ?? 0), 0))
      : null,
    renderer: renderer?.privateMB ?? null,
    heap: heap === null ? null : rounded(heap),
    cpu: rounded(rows.reduce((n, row) => n + row.cpu, 0)),
    rendererFds: renderer?.fds ?? null,
    gpuFds: rows.find((row) => row.role === 'GPU')?.fds ?? null
  }
}

async function countFds(pid: number) {
  try {
    return (await readdir('/proc/' + pid + '/fd')).length
  } catch {
    return null
  }
}

export class DeveloperRecorder {
  private readonly files: Record<Recording, DebugFile>
  private lines: LogLine[] = []
  private points: Point[] = []
  private summary: SampleSummary = {}
  private incidents = 0
  private processes: ProcessReading[] = []
  private lineId = 0
  private pointId = 0
  private capturing = false
  private interval = 0
  private timer?: ReturnType<typeof setTimeout>
  private epoch = 0
  private failed = false
  private closed = false
  private playback = ''
  private error = false
  private report?: { id: number; resolve: (value: number | null) => void }

  constructor(
    root: string,
    private app: Pick<App, 'getAppMetrics'>,
    private renderer: () => WebContents | undefined
  ) {
    this.files = { runtime: new DebugFile(root, 'runtime'), memory: new DebugFile(root, 'memory') }
    this.incidents = incidentCount(root)
  }
  refreshIncidents(root: string) {
    this.incidents = incidentCount(root)
  }

  sync(p: RecordingPrefs) {
    if (this.closed) return
    const started = !this.capturing && p.consoleCapture
    const logging = this.capturing && this.writing !== p.runtimeLogEnabled
    this.files.runtime.configure(p.consoleCapture && p.runtimeLogEnabled, p.runtimeLogMode)
    this.files.memory.configure(p.memoryMonitor && p.memoryLogEnabled, p.memoryLogMode)
    this.capturing = p.consoleCapture
    this.writing = p.runtimeLogEnabled
    if (!this.capturing) this.lines = []
    if (started || (logging && this.writing)) this.log('info', '[App] Runtime capture started')
    const interval = p.memoryMonitor ? p.memoryInterval * 1000 : 0
    if (interval === this.interval) return
    this.stopTimer()
    this.interval = interval
    if (interval) void this.sample(this.epoch)
    else this.clear('memory')
    this.log(
      'info',
      interval ? '[Monitor] Sampling every ' + p.memoryInterval + 's' : '[Monitor] Sampling stopped'
    )
  }
  private writing = false
  observe(s: Pick<State, 'prefs' | 'playing' | 'session' | 'error'>) {
    this.sync(s.prefs)
    if (!this.capturing || this.closed) return
    const playback = [s.session, s.playing, s.prefs.output].join('/')
    if (playback !== this.playback) {
      this.playback = playback
      this.log('info', '[Playback] ' + (s.playing ? 'Playing' : 'Idle') + ' · ' + s.prefs.output)
    }
    if (s.error && !this.error) this.log('error', '[Playback] Player reported an error')
    this.error = !!s.error
  }
  attach(contents: WebContents) {
    contents.on('console-message', (details) => {
      if (!this.capturing || contents.isDestroyed() || details.frame !== contents.mainFrame) return
      this.log(details.level === 'warning' ? 'warn' : details.level, details.message)
    })
    contents.on('did-finish-load', () => this.log('info', '[UI] Main window ready'))
    contents.on('render-process-gone', (_e, d) => this.log('error', '[UI] Renderer stopped · ' + d.reason))
    contents.on('unresponsive', () => this.log('warn', '[UI] Window unresponsive'))
    contents.on('responsive', () => this.log('info', '[UI] Window responsive'))
  }
  log(level: Level, input: string) {
    if (!this.capturing || this.closed) return
    const text = safeMessage(input)
    if (!text) return
    const tag = /^\[([\p{L}\p{N} ._:-]{1,36})\]\s*/u.exec(text)
    const line = {
      id: ++this.lineId,
      at: Date.now(),
      level,
      scope: tag?.[1] || 'UI',
      text: tag ? text.slice(tag[0].length) : text
    }
    this.lines.push(line)
    if (this.lines.length > logCapacity) this.lines.shift()
    if (this.writing) this.files.runtime.add(formatLine(line))
  }

  // The sandbox reports only a byte count for the requested sample. Never
  // evaluate page code, and never use an old value when the UI is hung.
  heap(id: unknown, bytes: unknown) {
    if (!this.report || this.report.id !== id) return
    this.report.resolve(
      typeof bytes === 'number' && Number.isFinite(bytes) && bytes >= 0 && bytes < 2 ** 48
        ? bytes / 1048576
        : null
    )
  }
  private readHeap(web: WebContents, id: number): Promise<number | null> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => done(null), 450)
      const done = (value: number | null) => {
        clearTimeout(timer)
        this.report = undefined
        resolve(value)
      }
      this.report = { id, resolve: done }
      try {
        web.send('diagnostic-heap', id)
      } catch {
        done(null)
      }
    })
  }
  private async sample(epoch: number) {
    const at = Date.now(),
      id = ++this.pointId
    try {
      const web = this.renderer()
      const pid = web && !web.isDestroyed() ? web.getOSProcessId() : 0
      const metrics = this.app.getAppMetrics()
      if (!metrics.length) throw Error()
      const [heap, rows] = await Promise.all([
        web && pid ? this.readHeap(web, id) : null,
        Promise.all(
          metrics.map(async (m): Promise<ProcessReading> => ({
            pid: m.pid,
            role: m.pid === pid ? 'Renderer' : m.type,
            working: rounded(m.memory.workingSetSize / 1024),
            privateMB: m.memory.privateBytes == null ? null : rounded(m.memory.privateBytes / 1024),
            cpu: rounded(m.cpu.percentCPUUsage),
            fds:
              process.platform === 'linux' && (m.pid === pid || m.type === 'GPU')
                ? await countFds(m.pid)
                : null
          }))
        )
      ])
      if (this.epoch !== epoch) return
      this.processes = rows
      const point = memoryPoint(rows, heap, id, at)
      for (const key of ['working','privateMB','renderer','heap','cpu','rendererFds','gpuFds'] satisfies SampleMetric[]) {
        const value = point[key]
        if (value === null || !Number.isFinite(value)) continue
        const prev = this.summary[key]
        this.summary[key] = prev ? {
          count: prev.count+1,
          high: Math.max(prev.high,value),
          low: Math.min(prev.low,value),
          mean: prev.mean + (value-prev.mean)/(prev.count+1)
        } : { count:1,high:value,low:value,mean:value }
      }
      this.points.push(point)
      if (this.points.length > sampleCapacity) this.points.shift()
      this.files.memory.add(JSON.stringify({ ...point, processes: rows }))
      this.failed = false
    } catch {
      if (this.epoch === epoch) this.failed = true
    } finally {
      if (this.epoch === epoch)
        this.timer = setTimeout(
          () => void this.sample(epoch),
          Math.max(10, this.interval - (Date.now() - at))
        )
    }
  }
  private stopTimer() {
    ++this.epoch
    clearTimeout(this.timer)
    this.report?.resolve(null)
  }
  clear(kind: Recording) {
    if (kind === 'runtime') this.lines = []
    else {
      this.points = []
      this.summary = {}
      this.processes = []
      this.failed = false
    }
  }
  read(kind: Recording, after: number): RecordPage {
    const file = this.files[kind]
    const logs = kind === 'runtime'
    return {
      lines: logs ? this.lines.filter((v) => v.id > after) : [],
      points: logs ? [] : this.points.filter((v) => v.id > after),
      processes: logs ? [] : this.processes,
      ...(logs ? { incidents:this.incidents } : { summary:{...this.summary} }),
      first: (logs ? this.lines : this.points)[0]?.id ?? 0,
      problem: !logs && this.failed ? 'sample' : file.problem,
      path: file.path,
      skipped: file.skipped
    }
  }
  async folder(kind: Recording) {
    const file = this.files[kind]
    file.flush()
    await mkdir(file.directory, { recursive: true })
    return file.directory
  }
  close() {
    this.stopTimer()
    this.log('info', '[App] Closing')
    this.closed = true
    this.files.runtime.flush()
    this.files.memory.flush()
  }
}

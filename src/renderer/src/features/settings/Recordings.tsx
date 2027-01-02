import { ListViewport } from '../../ui/ListViewport'
import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { useEffect, useRef, useState } from 'react'
import { Activity, FileText, FolderOpen, Maximize2 } from 'lucide-react'
import type { Shared } from '../../lib/appContract'
import { bindings, chord, blockedShortcut, editingShortcut } from '../../../../shared/keys'
import {
  sampleIntervals,
  type RecordPage,
  type Recording,
  type RecordAction
} from '../../../../shared/developer'
import { Layer, useDialogFocus } from '../../ui/Popups'
import { Reveal } from '../../ui/Disclosure'
import { ChoiceSetting, SettingRow } from './SettingExplanation'
import { LogViewer } from './LogViewer'
import { MemoryChart } from './MemoryChart'
import './recordings.css'

type Props = Pick<Shared, 's' | 'set' | 'en'>
type View = Props & { kind: Recording; expanded?: boolean }
const chordFor = (kind: Recording) => (kind === 'runtime' ? 'Alt+Shift+D' : 'Alt+Shift+M')
const overlayEvent = 'lightmusic-recording'
const empty: RecordPage = {
  lines: [],
  points: [],
  processes: [],
  path: '',
  problem: '',
  first: 0,
  skipped: 0
}

// 主进程负责记录，仅已挂载的查看器轮询变化，不轮询播放状态。空闲时复用数组，移除已淘汰的行。
function useRecording(kind: Recording) {
  const [data, show] = useState(empty)
  const [failed, fail] = useState(false)
  const [folderError, warn] = useState(false)
  const cursor = useRef(0)
  const seq = useRef(0)
  const root = useRef<HTMLDivElement>(null)
  async function read(action: RecordAction) {
    if (action === 'folder') {
      warn(false)
      try {
        await window.light.recording(kind, action, cursor.current)
      } catch {
        warn(true)
      }
      return
    }
    const ticket = ++seq.current
    try {
      const next = await window.light.recording(kind, action, action === 'clear' ? 0 : cursor.current)
      if (seq.current !== ticket) return
      fail(false)
      const id = next.lines.at(-1)?.id ?? next.points.at(-1)?.id
      cursor.current = id ?? (next.first ? cursor.current : 0)
      show((prev) => {
        if (
          !id &&
          next.first === prev.first &&
          next.problem === prev.problem &&
          next.skipped === prev.skipped &&
          next.incidents === prev.incidents &&
          next.path === prev.path
        )
          return prev
        return {
          ...next,
          lines: next.first ? [...prev.lines.filter((v) => v.id >= next.first), ...next.lines] : [],
          points: next.first ? [...prev.points.filter((v) => v.id >= next.first), ...next.points] : []
        }
      })
    } catch {
      if (ticket === seq.current) fail(true)
    }
  }
  useEffect(() => {
    let disposed = false
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      if (!document.hidden && !root.current?.closest('[inert]')) await read('read')
      if (!disposed) timer = setTimeout(refresh, 700)
    }
    void refresh()
    return () => {
      disposed = true
      seq.current++
      clearTimeout(timer)
    }
  }, [kind])
  return {
    root,
    data,
    failed,
    folderError,
    clear: () => void read('clear'),
    folder: () => void read('folder')
  }
}

function RecordingView({ kind, s, set, en, expanded }: View) {
  const p = s.prefs
  const runtime = kind === 'runtime'
  const file = runtime ? 'runtimeLogEnabled' : 'memoryLogEnabled'
  const mode = runtime ? 'runtimeLogMode' : 'memoryLogMode'
  const { root, data, failed, folderError, clear, folder } = useRecording(kind)
  const cn = (zh: string, english: string) => (en ? english : zh)
  const title = runtime
    ? cn('日志写入本地文件', 'Write logs to file')
    : cn('采样写入本地文件', 'Write samples to file')
  const modeTitle = runtime ? cn('日志写入模式', 'Log file mode') : cn('采样写入模式', 'Sample file mode')
  const controls = (
    <div className="dev-output">
      {!runtime && (
        <ChoiceSetting
          pref="memoryInterval"
          title={cn('采样间隔', 'Sample interval')}
          en={en}
          value={p.memoryInterval}
          options={sampleIntervals.map((t) => [t, t + cn(' 秒', ' s')] as const)}
          change={(memoryInterval) => set({ memoryInterval })}
        />
      )}
      <SettingRow pref={file} title={title} en={en}>
        <input type="checkbox" checked={p[file]} onChange={(e) => set({ [file]: e.target.checked })} />
      </SettingRow>
      <Reveal>
        {p[file] && (
          <div className="dev-disk">
            <ChoiceSetting
              pref={mode}
              title={modeTitle}
              en={en}
              value={p[mode]}
              options={
                [
                  ['append', cn('追加', 'Append')],
                  ['overwrite', cn('覆盖', 'Overwrite')]
                ] as const
              }
              change={(value) => set({ [mode]: value })}
            />
            <p className="dev-note">
              {cn(
                '每天一个文件，最多 16 MiB，保留 7 天。覆盖仅在本次启动首次写入时清空当天文件。',
                'One file per day, up to 16 MiB. Keep 7 days. Overwrite resets today’s file only on the first write of this launch.'
              )}
            </p>
          </div>
        )}
      </Reveal>
      <div className="dev-folder">
        <button onClick={folder} className="pill">
          <FolderOpen size={15} />
          {cn('打开目录', 'Open folder')}
        </button>
        <span>{p[file] ? data.path : cn('仅在内存中保留', 'In memory only')}</span>
      </div>
      {folderError && <p role="alert">{cn('无法打开日志目录。', 'Could not open the log folder.')}</p>}
      {kind === 'runtime' && <div className="dev-note">
        {cn('此目录另存本机诊断。incidents 最多保留 20 份异常摘要，updates 保留两份各 256 KiB 的更新记录。即使关闭运行日志也会记录，不自动上传，可在目录中删除。',
          'This folder also holds local diagnostics. incidents keeps up to 20 crash summaries and updates keeps two 256 KiB logs. These are independent of runtime logging. They are never uploaded automatically. Delete them in the folder.')}
        <Reveal>{!!data.incidents && <span role="status">
          {cn('启动或上次异常时的报告数','Reports at launch or last failure')} · {data.incidents}
        </span>}</Reveal>
      </div>}
    </div>
  )
  return (
    <div ref={root} className="dev-recording">
      {!expanded && controls}
      {(failed || data.problem) && (
        <p role="alert">
          {failed && <BusyIcon />}
          {failed
            ? cn('诊断数据读取失败，正在重试…', 'Could not read diagnostics. Retrying…')
            : data.problem === 'sample'
              ? cn('采样暂时不可用。', 'Sampling temporarily unavailable.')
              : data.problem === 'full'
                ? cn('今天的文件已达上限，已停止写入。', 'Today’s file is full. Writes suspended.')
                : cn(
                    '无法写入，请检查目录权限和可用空间。',
                    'Write failed. Check permissions and disk space.'
                  )}
        </p>
      )}
      {data.skipped > 0 && (
        <p className="dev-note">
          {cn('本次启动未写入文件的记录数为 ', 'Entries not written this session · ') + data.skipped}
        </p>
      )}
      {runtime ? (
        <LogViewer lines={data.lines} clear={clear} en={en} />
      ) : (
        <MemoryChart points={data.points} summary={data.summary} processes={data.processes} clear={clear} en={en} />
      )}
      {expanded && controls}
    </div>
  )
}

export function RecordingPanel(props: View) {
  const { s, set, en, kind, expanded } = props
  const runtime = kind === 'runtime'
  const toggle = runtime ? 'consoleCapture' : 'memoryMonitor'
  const enabled = s.prefs[toggle]
  const cn = (zh: string, english: string) => (en ? english : zh)
  const key = chordFor(kind)
  const available = s.prefs.shortcutsOn && !bindings.some((k) => s.prefs[k] === key)
  const Icon = runtime ? FileText : Activity
  return (
    <div className="dev-recorder" data-recording={kind}>
      <SettingRow
        pref={toggle}
        title={
          runtime
            ? cn('采集运行日志', 'Capture runtime logs')
            : cn('监控内存与 CPU', 'Monitor memory and CPU')
        }
        en={en}
      >
        <input type="checkbox" checked={enabled} onChange={(e) => set({ [toggle]: e.target.checked })} />
      </SettingRow>
      <div className="dev-bar dev-toolbar">
        <small data-running={enabled}>
          <Icon size={14} />
          {enabled
            ? runtime
              ? cn('最近 1,000 条', 'Last 1,000 entries')
              : cn('最近 300 次采样', 'Last 300 samples')
            : cn('已关闭', 'Off')}
        </small>
        {!expanded && (
          <button onClick={() => window.dispatchEvent(new CustomEvent(overlayEvent, { detail: kind }))}>
            <Maximize2 size={14} />
            {cn('展开查看', 'Expand')}
            {available && <kbd>{key}</kbd>}
          </button>
        )}
      </div>
      <p className="dev-note">
        {runtime
          ? cn(
              '按 [模块] 识别日志来源。常见路径和凭据会被遮盖，分享前请核对内容。',
              'A [module] prefix identifies the source. Review before sharing, even with automatic masking.'
            )
          : cn(
              '关闭面板后继续采样。关闭监控会停止采样并清空曲线。',
              'Samples continue after closing this panel. Turning monitoring off clears the chart.'
            )}
      </p>
      <Reveal>{enabled && <RecordingView {...props} />}</Reveal>
    </div>
  )
}

function MonitorDialog({ close, ...props }: View & { close: () => void }) {
  const { kind, en } = props
  const ref = useDialogFocus<HTMLElement>('recordings')
  const title = kind === 'runtime' ? (en ? 'Runtime log' : '运行日志') : en ? 'Memory monitor' : '内存监控'
  return (
    <div
      className="backdrop dev-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        ref={ref}
        className="dialog"
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header>
          <h3>{title}</h3>
          <span className="list-return-slot" aria-hidden />
          <button aria-label={en ? 'Close' : '关闭'} onClick={close}>
            <Icon name="close" size={19} />
          </button>
        </header>
        <ListViewport en={en} className="body" returnDock="toolbar">
          <RecordingPanel {...props} expanded />
        </ListViewport>
      </section>
    </div>
  )
}

export function DeveloperOverlay(props: Props) {
  const [kind, open] = useState<Recording>()
  const p = props.s.prefs
  useEffect(() => {
    function show(e: Event) {
      const value = (e as CustomEvent).detail
      if (value === 'runtime' || value === 'memory') open(value)
    }
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || document.querySelector('dialog[open],.popup-menu')) return
      if (kind && e.key === 'Escape') {
        if ((e.target as Element)?.closest?.('select:open')) return
        e.preventDefault()
        e.stopImmediatePropagation()
        open(undefined)
        return
      }
      if (!p.shortcutsOn || blockedShortcut(e, 'recordings') || editingShortcut(e) || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return
      const value = chord(e)
      const target =
        value === chordFor('runtime') ? 'runtime' : value === chordFor('memory') ? 'memory' : null
      if (!target || bindings.some((k) => p[k] === value)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!e.repeat) open(kind === target ? undefined : target)
    }
    window.addEventListener(overlayEvent, show)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener(overlayEvent, show)
      window.removeEventListener('keydown', key, true)
    }
  }, [p, kind])
  return (
    <Layer fullscreen>
      {kind && <MonitorDialog {...props} key={kind} kind={kind} close={() => open(undefined)} />}
    </Layer>
  )
}

import { Icon } from '../../ui/Controls'
import { ListEnd } from '../../ui/LazyTail'
import { useRef, useState, useMemo } from 'react'
import { Segments } from '../../ui/Controls'
import { FieldClear } from '../../ui/Inputs'
import { Check, Copy, Search } from 'lucide-react'
import { formatLine, type LogLine, type Level } from '../../../../shared/developer'

const logBatch = 80
const levelNames: Record<Level, [string, string]> = {
  info: ['信息', 'Info'],
  warn: ['警告', 'Warning'],
  error: ['错误', 'Error'],
  debug: ['调试', 'Debug']
}
const levels = ['all', ...Object.keys(levelNames)] as (Level | 'all')[]
type Props = { lines: LogLine[]; clear: () => void; en: boolean }
export function LogViewer({ lines, en, clear }: Props) {
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const [filter, search] = useState('')
  const [level, showLevel] = useState<Level | 'all'>('all')
  const [scope, showScope] = useState('')
  const [paused, freeze] = useState<LogLine[]>()
  const [selected, pick] = useState<number[]>([])
  const [result, notify] = useState<'copied' | 'failed'>()
  const [limit, expand] = useState(logBatch)
  const last = useRef<number | undefined>(undefined)
  const entries = paused ?? lines
  const scopes = useMemo(() => Array.from(new Set(entries.map((row) => row.scope))).sort(), [entries])
  const visible = useMemo(() => {
    const word = filter.trim().toLowerCase()
    return entries
      .filter(
        (l) =>
          (level === 'all' || level === l.level) &&
          (!scope || l.scope === scope) &&
          (!word || ('[' + l.scope + '] ' + l.text).toLowerCase().includes(word))
      )
      .reverse()
  }, [entries, scope, level, filter])
  const chosen = visible.filter((v) => selected.includes(v.id))
  const target = chosen.length ? chosen : visible
  function reset() {
    notify(undefined)
    pick([])
    last.current = undefined
    expand(logBatch)
  }
  function select(id: number, range: boolean, add: boolean) {
    notify(undefined)
    const index = visible.findIndex((l) => l.id === last.current)
    if (range && index >= 0) {
      const end = visible.findIndex((l) => l.id === id)
      pick(visible.slice(Math.min(index, end), Math.max(index, end) + 1).map((v) => v.id))
    } else if (add) pick(selected.includes(id) ? selected.filter((n) => n !== id) : [...selected, id])
    else pick(selected.length === 1 && selected[0] === id ? [] : [id])
    last.current = id
  }
  async function copy() {
    if (!target.length) return
    try {
      await navigator.clipboard.writeText([...target].reverse().map(formatLine).join('\n'))
      notify('copied')
    } catch {
      notify('failed')
    }
  }
  const time = (at: number) => new Date(at).toTimeString().slice(0, 8)
  return (
    <div
      className="dev-log"
      onKeyDown={(e) => {
        if (
          (e.ctrlKey || e.metaKey) &&
          e.key.toLowerCase() === 'c' &&
          !(e.target instanceof HTMLInputElement) &&
          !window.getSelection()?.toString()
        ) {
          e.preventDefault()
          void copy()
        }
      }}
    >
      <div className="dev-query">
        <div>
          <Search size={15} />
          <input
            value={filter}
            onChange={(e) => {
              search(e.target.value)
              reset()
            }}
            aria-label={cn('搜索运行日志', 'Search logs')}
            placeholder={cn('搜索日志或模块', 'Find text or module')}
          />
          <FieldClear
            visible={!!filter}
            label={cn('清除筛选', 'Clear filter')}
            size={14}
            icon="clearFilters"
            onClear={() => {
              search('')
              reset()
            }}
          />
        </div>
        <Segments
          label={cn('日志级别', 'Log level')}
          items={levels.map((k) => (k === 'all' ? cn('全部', 'All') : levelNames[k][en ? 1 : 0]))}
          keys={levels}
          value={levels.indexOf(level)}
          change={(index) => {
            showLevel(levels[index])
            reset()
          }}
        />
        <select
          aria-label={cn('日志模块', 'Log module')}
          value={scope}
          onChange={(e) => {
            showScope(e.target.value)
            reset()
          }}
        >
          <option value="">{cn('全部模块', 'All modules')}</option>
          {scope && !scopes.includes(scope) && <option>{scope}</option>}
          {scopes.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
      </div>
      <div
        className="dev-lines"
        tabIndex={0}
        role="group"
        aria-label={cn('日志内容', 'Log entries')}
        onScroll={(e) => {
          const node = e.currentTarget
          if (node.scrollTop + node.clientHeight >= node.scrollHeight - 60 && limit < visible.length)
            expand((n) => n + logBatch)
        }}
      >
        {visible.length === 0 && (
          <p>
            {entries.length
              ? cn('没有匹配的日志', 'No matching entries')
              : cn('等待新的运行日志…', 'Waiting for new entries…')}
          </p>
        )}
        {visible.slice(0, limit).map((line) => (
          <button
            type="button"
            key={line.id}
            className="dev-line"
            data-level={line.level}
            aria-pressed={selected.includes(line.id)}
            onClick={(e) => select(line.id, e.shiftKey, e.ctrlKey || e.metaKey)}
          >
            <time>{time(line.at)}</time>
            <b>{levelNames[line.level][en ? 1 : 0]}</b>
            <span>
              <em>[{line.scope}]</em> {line.text}
            </span>
          </button>
        ))}
        {visible.length > logBatch && visible.length <= limit && <ListEnd kind="logs" en={en} />}
      </div>
      <div className="dev-bar">
        <small role="status">
          {result === 'failed'
            ? cn('复制失败', 'Copy failed')
            : result === 'copied'
              ? cn('已复制', 'Copied')
              : (chosen.length ? cn('已选 ', 'Selected ') + chosen.length + ' · ' : '') +
                visible.length +
                ' / ' +
                entries.length}
        </small>
        <button
          onClick={() => {
            freeze(paused ? undefined : lines)
            reset()
          }}
          aria-pressed={!!paused}
        >
          {paused ? <Icon name="logsResume" size={14} /> : <Icon name="logsPause" size={14} />}
          {paused ? cn('继续刷新', 'Resume') : cn('暂停刷新', 'Pause view')}
        </button>
        <button disabled={!target.length} onClick={() => void copy()}>
          {result === 'copied' ? <Check size={14} /> : <Copy size={14} />}
          {chosen.length ? cn('复制选中', 'Copy selection') : cn('复制结果', 'Copy results')}
        </button>
        <button
          onClick={() => {
            reset()
            freeze(undefined)
            clear()
          }}
          disabled={!lines.length && !paused}
        >
          <Icon name="logsClear" size={14} />
          {cn('清空', 'Clear')}
        </button>
      </div>
      <p className="dev-note">
        {cn(
          '按住 Ctrl 或 ⌘ 多选，Shift 连选。暂停只冻结视图，清空只移除内存记录。',
          'Ctrl or ⌘ adds rows. Shift selects a range. Pause freezes this view. Clear affects the buffer only.'
        )}
      </p>
    </div>
  )
}

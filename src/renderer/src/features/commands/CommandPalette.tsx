import { openModal, closeModal } from '../../ui/modalMotion'
import { recall, useRecord } from '../../ui/browseMemory'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Icon } from '../../ui/Controls'
import { ListEnd } from '../../ui/LazyTail'
import { useResultSelection } from '../../lib/Interactions'
import {
  commandIds,
  commandGroups,
  commandKey,
  groups,
  displayChord,
  executeCodes,
  type CommandGroup
} from '../../../../shared/commandKeys'
import { chord } from '../../../../shared/keys'
import { askUser } from '../../ui/DecisionDialog'
import { groupIcons, groupNames } from './ShortcutEditor'
import { PaletteTools } from './PaletteTools'
import { useAccounts } from '../accounts/session'
import { CommandRail } from './CommandRail'
import { parseQueue, queueMatcher } from './commandSyntax'
import { englishCommand, loadPhonetics, parseQuery } from './commandQuery'
import { playerCommands, type Action, type PaletteContext } from './playerCommands'
import './commands.css'

const storageKey = 'lightmusic.commands.v1'
const queueBatch = 60
// The results heading and accessible names retain the full category names.
const shortNames: Partial<Record<CommandGroup, string>> = {
  panel: 'Palette',
  library: 'Library',
  lyrics: 'Lyrics',
  sound: 'Sound',
  tools: 'Tools',
  settings: 'Settings'
}
type Usage = { pinned: string[]; recent: string[]; frequency: Record<string, number> }
function loadUsage(): Usage {
  const ids = (value: unknown) =>
    Array.isArray(value) ? [...new Set(value.filter((x): x is string => commandIds.includes(x)))] : []
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) || '{}')
    const frequency: Record<string, number> = {}
    for (const id of commandIds) {
      const value = data.frequency?.[id]
      if (Number.isSafeInteger(value) && value > 0) frequency[id] = value
    }
    return { pinned: ids(data.pinned), recent: ids(data.recent).slice(0, 5), frequency }
  } catch {
    return { pinned: [], recent: [], frequency: {} }
  }
}

function Palette({ close, initial, chosen, ...ctx }: PaletteContext & { close: () => void; initial: string; chosen?: (id:string,title:string)=>void }) {
  const { s, en, send } = ctx
  const tr = (zh: string, english: string) => (en ? english : zh)
  const dialog = useRef<HTMLDialogElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const [input, change] = useState(initial)
  const [phonetics, ready] = useState(false)
  useEffect(() => {
    let mounted = true
    void loadPhonetics()
      .then(() => {
        if (mounted) ready(true)
      })
      .catch(() => {})
    return () => {
      mounted = false
    }
  }, [])
  const [usage, update] = useState(loadUsage)
  const { selection, cursor, select, pointerProps, hovered, clearPreview } = useResultSelection()
  const [limit, extend] = useState(queueBatch)
  const parsed = parseQuery(input)
  const { id, text } = parsed
  const queue = id === 'queue'
  const primary = s.windowing?.platform === 'darwin' ? '⌘' : 'Ctrl+'
  const title = tr('命令面板', 'Command palette')

  useLayoutEffect(() => {
    const node = dialog.current!
    openModal(node)
    field.current?.focus()
    return () => closeModal(node)
  }, [])

  // A parameter editor has one parent. Typing, filtering and changing groups
  // inside the palette must not create additional Back steps.
  const parent = useRef<{ input: string; index: number; top: number } | undefined>(undefined)
  const restoreTop = useRef<number | undefined>(undefined)
  function rememberList(at: number) {
    parent.current = { input, index: Math.max(0, at), top: results.current?.scrollTop || 0 }
  }
  function edit(value: string) {
    if (parent.current && !parseQuery(value).id) parent.current = undefined
    change(value)
    select(0)
    extend(queueBatch)
    if (results.current) results.current.scrollTop = 0
    field.current?.focus()
  }
  function save(value: Usage) {
    update(value)
    // Persist only the command IDs. Searches, arguments and tracks stay private.
    try {
      localStorage.setItem(storageKey, JSON.stringify(value))
    } catch {
      // In a read-only profile the panel still works for this session.
    }
  }
  const filter = useMemo(() => parseQueue(queue ? text : ''), [queue, text])
  const [category, showGroup] = useState<CommandGroup | undefined>(() =>
    !initial && s.prefs.rememberCommandGroup ? groups.find((item) => item === recall('command', 'commands.group')) : undefined)
  useRecord('command', 'commands.group', category ?? '', !initial && s.prefs.rememberCommandGroup)
  const tracks = useMemo(() => {
    if (!queue) return []
    const match = queueMatcher(filter)
    return s.queue.flatMap(({ key, id }, index) => {
      const track = s.tracks[id]
      if (!track || !match(track, index)) return []
      return [{ key, track, index }]
    })
  }, [queue, filter, s.queue, s.tracks])
  const single = id === 'execute'
  const batch = queue && filter.action
  const accounts = useAccounts(false)
  const transient = (id: string) => /^(personal|sync)-/.test(id)
  const actions = useMemo(
    () => (queue ? [] : playerCommands({ ...ctx, accounts: accounts ?? undefined }, single ? { id: undefined, text: '' } : parsed, edit)),
    [s, en, input, ctx.time, ctx.total, ctx.liked, phonetics, accounts]
  )
  function batchCommand(): Action {
    const flag = filter.action!
    const action =
      flag === 'next'
        ? tr('优先播放', 'Play next')
        : flag === 'end'
          ? tr('移至队尾', 'Move to end')
          : tr('移出队列', 'Remove')
    const affected=tracks.filter(row=>flag==='end'||row.key!==s.current)
    const title = action + ' · ' + affected.length + (affected.length<tracks.length?tr('（保留当前）',' (keep current)'):'')
    return {
      id: 'batch',
      icon: flag === 'next' ? 'queueMoveNext' : flag === 'end' ? 'queueMoveEnd' : 'queueRemove',
      zh: title,
      en: title,
      detail: ['--'+flag,...affected.slice(0,3).map(({track,index})=>'#'+(index+1)+' '+track.title)].join(' · '),
      run: async () => {
        const ids = affected.map((row) => row.key)
        if(!ids.length)return
        if (flag === 'remove') {
          const result = await askUser({
            kind: 'remove',
            title: tr('从队列移除 ' + ids.length + ' 项？', 'Remove ' + ids.length + ' entries?'),
            description: tr(
              '文件会保留，可用「撤销队列更改」恢复。',
              'Files are kept. Use Undo queue edit to restore the entries.'
            ),
            confirm: tr('移除', 'Remove')
          })
          if (result === 'confirm') send({type:'queueEdit',action:'remove',keys:ids,version:s.queueView?.version})
        } else send({type:'queueEdit',action:flag==='next'?'next':'tail',keys:ids,version:s.queueView?.version})
      }
    }
  }
  let items: Action[] = queue
    ? tracks.slice(0, limit).map(({ key, track, index }) => ({
        id: key,
        icon: track.video ? 'playVideo' : 'track',
        zh: track.title,
        en: track.title,
        detail: ['#' + (index + 1), track.artist, key === s.current && tr('当前', 'Current')]
          .filter(Boolean)
          .join(' · '),
        run: () => send({ type: 'select', id: key })
      }))
    : single
      ? Object.entries(executeCodes).flatMap(([key, value]) => {
          const found = actions.find((a) => a.id === value)
          return found && (!text || key === text) ? [{ ...found, shortcut: key.toUpperCase() }] : []
        })
      : actions.filter((a) => id || !category || (category === 'settings' && transient(a.id)) || commandGroups[category].split(' ').includes(a.id))
  if (batch && tracks.length) {
    const action = batchCommand()
    items = [action, ...items.map((item) => ({ ...item, disabled: tr('预览', 'Preview') }))]
  }
  const home = !text && !id
  const favorites = [...usage.pinned, ...usage.recent]
  if (home) {
    const rank = (a: Action) => {
      const i = favorites.indexOf(a.id)
      return i < 0 ? favorites.length : i
    }
    items.sort(
      (a, b) =>
        Number(!!a.disabled) - Number(!!b.disabled) ||
        rank(a) - rank(b) ||
        (usage.frequency[b.id] || 0) - (usage.frequency[a.id] || 0)
    )
  }
  const count = queue ? tracks.length + (batch && tracks.length ? 1 : 0) : items.length
  const index = Math.min(selection, items.length - 1)
  const current = items[index]
  const pinnable = !id && !!current && !transient(current.id)
  const pinned = pinnable && usage.pinned.includes(current.id)
  const pinTitle = pinned ? tr('取消置顶', 'Unpin') : tr('置顶命令', 'Pin command')
  const group = single
    ? tr('单键执行', 'Execute mode')
    : queue
      ? tr('播放队列', 'Play queue')
      : id
        ? tr('命令预览', 'Command preview')
        : category
          ? tr(...groupNames[category])
          : home
            ? tr('全部命令', 'All commands')
            : tr('匹配命令', 'Matching commands')
  const hint = queue
    ? tr('歌名、歌手、专辑或 #序号', 'Title, artist, album or #number')
    : tr('输入命令，如「音量 35」', 'Try “volume 35” or “queue”')

  useLayoutEffect(() => {
    if (restoreTop.current != null && results.current) {
      results.current.scrollTop = restoreTop.current
      restoreTop.current = undefined
    } else results.current?.children[cursor.index]?.scrollIntoView({ block: 'nearest' })
  }, [cursor, input])

  function pin() {
    if (!pinnable) return
    const ids = pinned ? usage.pinned.filter((x) => x !== current.id) : [current.id, ...usage.pinned]
    save({ ...usage, pinned: ids })
    if (home) select(0)
    field.current?.focus()
  }
  function execute(item: Action) {
    if (!item || item.disabled) return
    if (item.editing && !id) rememberList(items.indexOf(item))
    if (!item.editing) {
      const used = queue
        ? batch
          ? batch === 'next'
            ? 'queueNext'
            : batch === 'end'
              ? 'queueEnd'
              : 'queueRemove'
          : 'find'
        : id && id !== 'execute'
          ? id
          : item.id
      if (!initial && !queue && !transient(used)) chosen?.(used, en ? item.en : item.zh)
      if (!transient(used)) save({
        ...usage,
        frequency: { ...usage.frequency, [used]: (usage.frequency[used] || 0) + 1 },
        recent: [used, ...usage.recent.filter((x) => x !== used)].slice(0, 5)
      })
      if (queue && !batch && s.prefs.queueKeepOpen) field.current?.focus()
      else close()
    }
    item.run()
  }
  function back() {
    if (id) {
      const previous = parent.current
      parent.current = undefined
      restoreTop.current = previous?.top
      change(previous?.input || '')
      select(previous?.index || 0)
      extend(queueBatch)
      field.current?.focus()
    } else if (category) {
      showGroup(undefined)
      edit('')
    } else close()
  }
  function key(e: KeyboardEvent<HTMLDialogElement>) {
    e.stopPropagation()
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    const modifier = primary === '⌘' ? e.metaKey : e.ctrlKey
    if (e.key === 'Escape') back()
    else if (
      (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key)) &&
      s.prefs.shortcutsOn &&
      !e.repeat &&
      chord(e) &&
      chord(e) === commandKey(s.prefs, 'palette', primary === '⌘')
    )
      close()
    else if (
      single &&
      e.target === field.current &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      e.key.length === 1 &&
      !text
    ) {
      const action = items.find((item) => item.id === executeCodes[e.key.toLowerCase()])
      if (action && !e.repeat) execute(action)
    } else if (modifier && !e.shiftKey && !e.altKey && pinnable && e.key.toLowerCase() === 'd') {
      if (!e.repeat) pin()
    } else if (e.target !== field.current) return
    else if (e.key === 'Tab' && text && !id && current?.editing && !e.shiftKey) {
      execute(current)
    } else if (e.key === 'Enter') {
      if (!e.repeat) execute(current)
    } else if (count && !input && (e.key === 'Home' || e.key === 'End')) {
      select(e.key === 'Home' ? 0 : count - 1)
    } else if (batch && ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].includes(e.key)) {
      results.current?.scrollBy(0, (e.key.endsWith('Up') ? -1 : 1) * (e.key.startsWith('Page') ? 240 : 45))
    } else if (count && ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].includes(e.key)) {
      const step = e.key.startsWith('Page') ? 6 : 1
      const next = e.key.endsWith('Up')
        ? index === 0
          ? count - 1
          : Math.max(0, index - step)
        : index === count - 1
          ? 0
          : Math.min(count - 1, index + step)
      if (next >= limit) extend(next + queueBatch)
      select(next)
    } else return
    e.preventDefault()
  }
  return (
    <dialog
      className="command-palette"
      aria-label={title}
      ref={dialog}
      onKeyDown={key}
      onCancel={(e) => {
        e.preventDefault()
        back()
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="command-body">
        <div className="command-search">
          {id ? (
            <button type="button" aria-label={tr('返回命令列表', 'Back to commands')} onClick={back}>
              <Icon name="back" />
            </button>
          ) : (
            <Icon name="commandPalette" size={24} />
          )}
          <input
            ref={field}
            role="combobox"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-label={title}
            aria-controls="command-results"
            autoComplete="off"
            spellCheck={false}
            maxLength={2000}
            aria-activedescendant={current ? 'command-' + index : undefined}
            placeholder={hint}
            value={input}
            onChange={(e) => edit(e.target.value)}
          />
          <button type="button" aria-label={tr('关闭', 'Close')} onClick={close}>
            <Icon name="close" size={17} />
          </button>
        </div>
        {!id && (
          <CommandRail
            en={en}
            categories
            label={tr('命令类别', 'Command categories')}
            items={([undefined, ...groups] as const).map((g) => ({
              key: g ?? 'all',
              label: g ? tr(...groupNames[g]) : tr('全部', 'All'),
              shortLabel: en && g ? shortNames[g] : undefined,
              icon: <Icon name={g ? groupIcons[g] : 'commandAll'} size={16} />,
              pressed: category === g,
              run: () => {
                showGroup(g)
                edit(input)
              }
            }))}
          />
        )}
        {id && <PaletteTools ctx={ctx} id={id} text={text} edit={edit} />}
        <div className="command-heading">
          <span role="status">
            {group} · {queue ? tracks.length : count}
            {queue && !text ? ' · ' + hint : ''}
          </span>
          {!id && (
            <button
              type="button"
              aria-label={tr('自定义快捷键', 'Customize shortcuts')}
              data-tip={tr('自定义快捷键', 'Customize shortcuts')}
              onClick={() => ctx.open('settings:shortcuts:commandKeys')}
            >
              <Icon name="shortcutsSettings" size={14} />
              <span>{tr('快捷键', 'Shortcuts')}</span>
            </button>
          )}
          {pinnable && (
            <button
              type="button"
              onClick={pin}
              aria-pressed={pinned}
              aria-label={pinTitle}
              data-tip={pinTitle + ' · ' + primary + 'D'}
            >
              <Icon name={pinned ? 'unpin' : 'pin'} size={14} />
              <span>{pinTitle}</span>
              <kbd>{primary}D</kbd>
            </button>
          )}
        </div>
        <div
          className="command-list scroll"
          data-pointing={hovered || undefined}
          onPointerLeave={clearPreview}
          id="command-results"
          role="listbox"
          aria-label={group}
          ref={results}
          onScroll={(e) => {
            const el = e.currentTarget
            if (queue && limit < count && el.scrollTop + el.clientHeight >= el.scrollHeight - 80)
              extend(limit + queueBatch)
          }}
        >
          {items.map((item, i) => {
            const top = !queue && usage.pinned.includes(item.id)
            const recent = home && !top && usage.recent.includes(item.id)
            return (
              <div
                role="option"
                id={'command-' + i}
                key={item.id}
                data-command={queue ? 'track' : item.id}
                aria-selected={index === i}
                aria-disabled={!!item.disabled}
                aria-setsize={count}
                aria-posinset={i + 1}
                onMouseDown={(e) => e.preventDefault()}
                {...(!batch && pointerProps(i))}
                onClick={() => execute(item)}
              >
                <Icon name={item.icon} size={19} />
                <span className="command-label">{en ? item.en : item.zh}</span>
                {!id && (
                  <code className="command-name" dir="ltr">
                    {englishCommand(item.id)}
                  </code>
                )}
                {top && <Icon name="pinned" size={14} label={tr('已置顶', 'Pinned')} />}
                {recent && <small>{tr('最近', 'Recent')}</small>}
                {(item.disabled || item.detail) && (
                  <span className="command-detail">{item.disabled || item.detail}</span>
                )}
                {(!item.disabled || single) && (s.prefs.shortcutsOn || single) && item.shortcut && (
                  <kbd>{displayChord(item.shortcut)}</kbd>
                )}
              </div>
            )
          })}
          {queue && tracks.length > queueBatch && tracks.length <= limit && (
            <div aria-hidden="true"><ListEnd en={en} kind="songs" /></div>
          )}
        </div>
        {!count && (
          <div className="command-empty">
            <Icon name={queue ? 'queue' : 'search'} size={28} />
            <strong>
              {queue
                ? filter.invalid
                  ? tr('检查筛选条件或批量操作', 'Check filters and flags')
                  : tr('未找到曲目', 'No matching tracks')
                : tr('未找到命令', 'No matching commands')}
            </strong>
            <span>
              {queue
                ? tr('示例 · 队列 --next @artist:歌手名', 'Try queue --next @artist:name')
                : tr('试试「播放」「倍速 1.25」或「搜索 歌名」', 'Try play, speed 1.25 or search title')}
            </span>
          </div>
        )}
        <div className="command-keys">
          {!id && (
            <button type="button" className="command-fast" onClick={() => { rememberList(index); edit(':') }}>
              <Icon name="commandExecute" size={15} />
              <kbd>:</kbd>
              {tr('单键执行', 'Execute mode')}
            </button>
          )}
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd>
            {tr('选择', 'Navigate')}
          </span>
          <span>
            <kbd>Enter</kbd>
            {tr('执行', 'Run')}
          </span>
          <span>
            <kbd>Esc</kbd>
            {id || category ? tr('返回', 'Back') : tr('关闭', 'Close')}
          </span>
        </div>
      </div>
    </dialog>
  )
}

// The audio clock ticks much faster than the visible time labels. Commands
// that need exact times read the live session position when executed.
export const CommandPalette = memo(
  Palette,
  (a, b) =>
    a.s === b.s &&
    a.initial === b.initial &&
    a.total === b.total &&
    a.liked === b.liked &&
    Math.floor(a.time) === Math.floor(b.time)
)
